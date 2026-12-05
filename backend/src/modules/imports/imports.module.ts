import { Body, Controller, Get, HttpCode, HttpStatus, Injectable, Module, OnModuleInit, Param, Post, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { parse } from 'csv-parse/sync';
import { stringify } from 'csv-stringify/sync';
import { Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AuthContext, CurrentUser, RequestId, Roles } from '../../common/decorators/auth.decorators';
import { AppException } from '../../common/errors/app.exception';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { buildEnvelope, escapeCsvCell } from '../../common/utils/response.util';
import { PrismaService } from '../../database/prisma.service';
import { QueueService } from '../../infrastructure/queue/queue.port';
import { StorageService } from '../../infrastructure/storage/storage.port';
import type { LeadSource } from '../../generated/prisma/enums';

export const ExecuteImportSchema = z.object({
  filename: z.string().trim().min(1).max(255),
  csvContent: z.string().min(1).max(10 * 1024 * 1024),
  entityType: z.enum(['LEAD']).default('LEAD'),
  duplicateStrategy: z.enum(['SKIP', 'UPDATE']).default('SKIP'),
  columnMapping: z.record(z.string()),
});

const LeadRowSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().max(40).optional(),
  jobTitle: z.string().trim().max(120).optional(),
  companyNameRaw: z.string().trim().max(160).optional(),
  estimatedValueCents: z.coerce.number().int().min(0).default(0),
  source: z.enum(['WEB_FORM', 'CSV_IMPORT', 'REFERRAL', 'LINKEDIN', 'OUTBOUND', 'MANUAL']).default('CSV_IMPORT'),
});

@Injectable()
export class ImportsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queueService: QueueService,
    private readonly storageService: StorageService,
  ) {}

  onModuleInit(): void {
    this.queueService.registerHandler<{ jobId: string; organizationId: string; userId: string; duplicateStrategy: 'SKIP' | 'UPDATE' }>(
      'csv-import',
      async (payload) => {
        await this.processImportJob(payload.jobId, payload.organizationId, payload.userId, payload.duplicateStrategy);
      },
    );
  }

  previewCsv(csvText: string) {
    const records = parse(csvText, {
      columns: true,
      skip_empty_lines: true,
      trim: true,
      bom: true,
      to_line: 6,
    }) as Record<string, string>[];

    const headers = records.length > 0 ? Object.keys(records[0]) : [];
    const suggestedMapping: Record<string, string> = {};
    for (const h of headers) {
      const norm = h.toLowerCase().replace(/[^a-z]/g, '');
      if (norm === 'firstname' || norm === 'first') suggestedMapping[h] = 'firstName';
      else if (norm === 'lastname' || norm === 'last') suggestedMapping[h] = 'lastName';
      else if (norm.includes('email')) suggestedMapping[h] = 'email';
      else if (norm.includes('phone')) suggestedMapping[h] = 'phone';
      else if (norm.includes('title') || norm.includes('role')) suggestedMapping[h] = 'jobTitle';
      else if (norm.includes('company')) suggestedMapping[h] = 'companyNameRaw';
      else if (norm.includes('value') || norm.includes('amount')) suggestedMapping[h] = 'estimatedValueDollars';
      else if (norm.includes('source')) suggestedMapping[h] = 'source';
    }

    return {
      headers,
      sampleRows: records.slice(0, 5),
      suggestedMapping,
    };
  }

  async enqueueImport(organizationId: string, userId: string, dto: z.infer<typeof ExecuteImportSchema>) {
    const storagePath = await this.storageService.putObject(
      `imports/${organizationId}/${Date.now()}-${dto.filename.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
      dto.csvContent,
    );

    const job = await this.prisma.importJob.create({
      data: {
        organizationId,
        uploadedById: userId,
        entityType: dto.entityType,
        filename: dto.filename,
        storagePath,
        status: 'QUEUED',
        columnMapping: dto.columnMapping,
      },
    });

    await this.queueService.enqueue('csv-import', {
      jobId: job.id,
      organizationId,
      userId,
      duplicateStrategy: dto.duplicateStrategy,
    });

    return job;
  }

  async processImportJob(jobId: string, organizationId: string, userId: string, duplicateStrategy: 'SKIP' | 'UPDATE') {
    const job = await this.prisma.importJob.findUnique({ where: { id: jobId } });
    if (!job) return;

    await this.prisma.importJob.update({
      where: { id: jobId },
      data: { status: 'PROCESSING' },
    });

    try {
      const rawBuf = await this.storageService.readObject(job.storagePath);
      const rows = parse(rawBuf.toString('utf8'), {
        columns: true,
        skip_empty_lines: true,
        trim: true,
        bom: true,
      }) as Record<string, string>[];

      const mapping = job.columnMapping as Record<string, string>;
      let createdRows = 0;
      let updatedRows = 0;
      let skippedRows = 0;
      const errorRows: Array<{ rowNumber: number; field: string; reason: string }> = [];

      for (let i = 0; i < rows.length; i++) {
        const raw = rows[i];
        const mapped: Record<string, unknown> = {};
        for (const [csvHeader, crmField] of Object.entries(mapping)) {
          if (!crmField) continue;
          if (crmField === 'estimatedValueDollars') {
            const num = Number(String(raw[csvHeader] ?? '0').replace(/[^0-9.-]/g, ''));
            mapped.estimatedValueCents = Number.isFinite(num) ? Math.max(0, Math.round(num * 100)) : 0;
          } else {
            mapped[crmField] = raw[csvHeader];
          }
        }

        const parsed = LeadRowSchema.safeParse(mapped);
        if (!parsed.success) {
          errorRows.push({
            rowNumber: i + 2,
            field: parsed.error.issues[0]?.path.join('.') || 'row',
            reason: parsed.error.issues[0]?.message || 'Invalid row data',
          });
          continue;
        }

        const existing = await this.prisma.lead.findFirst({
          where: { organizationId, email: parsed.data.email, deletedAt: null },
        });

        if (existing) {
          if (duplicateStrategy === 'UPDATE') {
            await this.prisma.lead.update({
              where: { id: existing.id },
              data: {
                firstName: parsed.data.firstName,
                lastName: parsed.data.lastName,
                phone: parsed.data.phone ?? existing.phone,
                jobTitle: parsed.data.jobTitle ?? existing.jobTitle,
                companyNameRaw: parsed.data.companyNameRaw ?? existing.companyNameRaw,
                estimatedValueCents: parsed.data.estimatedValueCents || existing.estimatedValueCents,
              },
            });
            updatedRows++;
          } else {
            skippedRows++;
          }
          continue;
        }

        await this.prisma.lead.create({
          data: {
            organizationId,
            ownerId: userId,
            firstName: parsed.data.firstName,
            lastName: parsed.data.lastName,
            email: parsed.data.email,
            phone: parsed.data.phone,
            jobTitle: parsed.data.jobTitle,
            companyNameRaw: parsed.data.companyNameRaw,
            estimatedValueCents: parsed.data.estimatedValueCents,
            source: parsed.data.source as LeadSource,
            status: 'NEW',
          },
        });
        createdRows++;
      }

      const finalStatus = errorRows.length > 0 && createdRows + updatedRows > 0
        ? 'PARTIAL_FAILURE'
        : errorRows.length > 0 && createdRows + updatedRows === 0
          ? 'FAILED'
          : 'COMPLETED';

      await this.prisma.importJob.update({
        where: { id: jobId },
        data: {
          status: finalStatus,
          totalRows: rows.length,
          processedRows: rows.length,
          createdRows,
          updatedRows,
          skippedRows,
          errorRows,
          completedAt: new Date(),
        },
      });
    } catch (err) {
      await this.prisma.importJob.update({
        where: { id: jobId },
        data: {
          status: 'FAILED',
          errorRows: [{ rowNumber: 0, field: 'file', reason: (err as Error).message }],
          completedAt: new Date(),
        },
      });
    }
  }

  async getJob(organizationId: string, jobId: string) {
    const job = await this.prisma.importJob.findFirst({ where: { id: jobId, organizationId } });
    if (!job) throw new AppException('NOT_FOUND', 'Import job not found.', HttpStatus.NOT_FOUND);
    return job;
  }

  async listJobs(organizationId: string) {
    return this.prisma.importJob.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: 25,
    });
  }

  async exportCsv(organizationId: string, entity: string): Promise<string> {
    if (entity === 'leads') {
      const leads = await this.prisma.lead.findMany({
        where: { organizationId, deletedAt: null },
        orderBy: { createdAt: 'desc' },
      });
      return stringify(
        leads.map((l) => ({
          id: escapeCsvCell(l.id),
          firstName: escapeCsvCell(l.firstName),
          lastName: escapeCsvCell(l.lastName),
          email: escapeCsvCell(l.email),
          phone: escapeCsvCell(l.phone),
          jobTitle: escapeCsvCell(l.jobTitle),
          company: escapeCsvCell(l.companyNameRaw),
          status: escapeCsvCell(l.status),
          source: escapeCsvCell(l.source),
          estimatedValueDollars: (l.estimatedValueCents / 100).toFixed(2),
          aiScore: l.aiScore ?? '',
          aiScoreTier: l.aiScoreTier ?? '',
          createdAt: l.createdAt.toISOString(),
        })),
        { header: true },
      );
    }

    if (entity === 'contacts') {
      const contacts = await this.prisma.contact.findMany({
        where: { organizationId, deletedAt: null },
        include: { company: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
      });
      return stringify(
        contacts.map((c) => ({
          id: escapeCsvCell(c.id),
          firstName: escapeCsvCell(c.firstName),
          lastName: escapeCsvCell(c.lastName),
          email: escapeCsvCell(c.email),
          phone: escapeCsvCell(c.phone),
          jobTitle: escapeCsvCell(c.jobTitle),
          company: escapeCsvCell(c.company?.name),
          lifecycleStage: escapeCsvCell(c.lifecycleStage),
          createdAt: c.createdAt.toISOString(),
        })),
        { header: true },
      );
    }

    if (entity === 'deals') {
      const deals = await this.prisma.deal.findMany({
        where: { organizationId, deletedAt: null },
        include: { stage: true, company: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
      });
      return stringify(
        deals.map((d) => ({
          id: escapeCsvCell(d.id),
          title: escapeCsvCell(d.title),
          company: escapeCsvCell(d.company?.name),
          stage: escapeCsvCell(d.stage.name),
          status: escapeCsvCell(d.status),
          amountDollars: (d.amountCents / 100).toFixed(2),
          probability: d.probability,
          lostReason: escapeCsvCell(d.lostReason),
          createdAt: d.createdAt.toISOString(),
        })),
        { header: true },
      );
    }

    throw new AppException('BAD_REQUEST', 'Unsupported export entity. Choose leads, contacts, or deals.', HttpStatus.BAD_REQUEST);
  }
}

@ApiTags('Imports & Exports')
@ApiBearerAuth()
@Controller()
export class ImportsController {
  constructor(private readonly importsService: ImportsService) {}

  @Post('imports/csv/preview')
  @HttpCode(HttpStatus.OK)
  @Roles('OWNER', 'ADMIN', 'MANAGER')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: multer.memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async previewCsv(
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body('csvContent') csvContent: string | undefined,
    @RequestId() requestId: string,
  ) {
    const raw = file ? file.buffer.toString('utf8') : csvContent;
    if (!raw || raw.trim().length === 0) {
      throw new AppException('VALIDATION_ERROR', 'CSV file or csvContent is required.', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const preview = this.importsService.previewCsv(raw);
    return buildEnvelope(
      {
        filename: file?.originalname ?? 'upload.csv',
        csvContent: raw,
        ...preview,
      },
      requestId,
    );
  }

  @Post('imports/csv/execute')
  @HttpCode(HttpStatus.ACCEPTED)
  @Roles('OWNER', 'ADMIN', 'MANAGER')
  async executeImport(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(ExecuteImportSchema)) dto: ReturnType<typeof ExecuteImportSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const job = await this.importsService.enqueueImport(auth.organizationId, auth.userId, dto);
    return buildEnvelope(job, requestId);
  }

  @Get('imports')
  @Roles('OWNER', 'ADMIN', 'MANAGER')
  async listJobs(@CurrentUser() auth: AuthContext, @RequestId() requestId: string) {
    const jobs = await this.importsService.listJobs(auth.organizationId);
    return buildEnvelope(jobs, requestId);
  }

  @Get('imports/:jobId')
  @Roles('OWNER', 'ADMIN', 'MANAGER')
  async getJob(@CurrentUser() auth: AuthContext, @Param('jobId') jobId: string, @RequestId() requestId: string) {
    const job = await this.importsService.getJob(auth.organizationId, jobId);
    return buildEnvelope(job, requestId);
  }

  @Get('exports/:entity')
  async exportEntity(
    @CurrentUser() auth: AuthContext,
    @Param('entity') entity: string,
    @Res() res: Response,
  ) {
    const csv = await this.importsService.exportCsv(auth.organizationId, entity);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="velocecrm-${entity}.csv"`);
    res.send(csv);
  }
}

@Module({
  controllers: [ImportsController],
  providers: [ImportsService],
  exports: [ImportsService],
})
export class ImportsModule {}
