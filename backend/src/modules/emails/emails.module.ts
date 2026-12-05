import { Body, Controller, Get, HttpCode, HttpStatus, Injectable, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { AuthContext, CurrentUser, RequestId, Roles } from '../../common/decorators/auth.decorators';
import { AppException } from '../../common/errors/app.exception';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { buildEnvelope } from '../../common/utils/response.util';
import { PrismaService } from '../../database/prisma.service';
import { MailerService } from '../../infrastructure/mailer/mailer.port';
import type { EmailCategory, EmailDraftStatus, EmailTone } from '../../generated/prisma/enums';

export const CreateTemplateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.enum(['COLD_OUTREACH', 'FOLLOW_UP', 'PROPOSAL', 'RENEWAL', 'CHECK_IN']).default('FOLLOW_UP'),
  subjectTemplate: z.string().trim().min(2).max(200),
  bodyTemplate: z.string().trim().min(5).max(10000),
  isShared: z.boolean().default(true),
});

export const UpdateTemplateSchema = CreateTemplateSchema.partial();

export const CreateDraftSchema = z.object({
  templateId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
  contactId: z.string().uuid().optional(),
  dealId: z.string().uuid().optional(),
  recipientEmail: z.string().trim().email().toLowerCase(),
  subject: z.string().trim().min(1).max(200),
  bodyText: z.string().trim().min(1).max(10000),
  tone: z.enum(['FORMAL', 'FRIENDLY', 'CONCISE', 'PERSUASIVE']).default('FRIENDLY'),
  variables: z.record(z.string()).optional(),
});

export const UpdateDraftSchema = z.object({
  recipientEmail: z.string().trim().email().toLowerCase().optional(),
  subject: z.string().trim().min(1).max(200).optional(),
  bodyText: z.string().trim().min(1).max(10000).optional(),
  tone: z.enum(['FORMAL', 'FRIENDLY', 'CONCISE', 'PERSUASIVE']).optional(),
});

export const SendDraftSchema = z.object({
  subject: z.string().trim().min(1).max(200).optional(),
  bodyText: z.string().trim().min(1).max(10000).optional(),
});

export function extractTemplateVariables(text: string): string[] {
  const matches = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    matches.add(m[1]);
  }
  return Array.from(matches);
}

export function renderTemplateString(template: string, variables: Record<string, string>): string {
  return template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_full, key: string) => variables[key] ?? `{{${key}}}`);
}

export function textToSafeHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
  return escaped
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, '<br/>')}</p>`)
    .join('');
}

@Injectable()
export class EmailsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
  ) {}

  async listTemplates(organizationId: string) {
    return this.prisma.emailTemplate.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createTemplate(organizationId: string, actorId: string, dto: z.infer<typeof CreateTemplateSchema>) {
    const variables = extractTemplateVariables(`${dto.subjectTemplate} ${dto.bodyTemplate}`);
    return this.prisma.emailTemplate.create({
      data: {
        organizationId,
        createdById: actorId,
        name: dto.name,
        category: dto.category as EmailCategory,
        subjectTemplate: dto.subjectTemplate,
        bodyTemplate: dto.bodyTemplate,
        variables,
        isShared: dto.isShared,
      },
    });
  }

  async updateTemplate(organizationId: string, id: string, dto: z.infer<typeof UpdateTemplateSchema>) {
    const existing = await this.prisma.emailTemplate.findFirst({ where: { id, organizationId } });
    if (!existing) throw new AppException('NOT_FOUND', 'Email template not found.', HttpStatus.NOT_FOUND);
    const subject = dto.subjectTemplate ?? existing.subjectTemplate;
    const body = dto.bodyTemplate ?? existing.bodyTemplate;
    return this.prisma.emailTemplate.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.category ? { category: dto.category as EmailCategory } : {}),
        variables: extractTemplateVariables(`${subject} ${body}`),
      },
    });
  }

  async listDrafts(organizationId: string, status?: EmailDraftStatus) {
    return this.prisma.emailDraft.findMany({
      where: {
        organizationId,
        ...(status ? { status } : {}),
      },
      include: {
        author: { select: { id: true, fullName: true } },
        approvedBy: { select: { id: true, fullName: true } },
        lead: { select: { id: true, firstName: true, lastName: true } },
        contact: { select: { id: true, firstName: true, lastName: true } },
        deal: { select: { id: true, title: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async createDraft(organizationId: string, actorId: string, dto: z.infer<typeof CreateDraftSchema>) {
    const vars = dto.variables ?? {};
    const subject = renderTemplateString(dto.subject, vars);
    const bodyText = renderTemplateString(dto.bodyText, vars);
    return this.prisma.emailDraft.create({
      data: {
        organizationId,
        authorId: actorId,
        templateId: dto.templateId,
        leadId: dto.leadId,
        contactId: dto.contactId,
        dealId: dto.dealId,
        recipientEmail: dto.recipientEmail,
        subject,
        bodyText,
        bodyHtml: textToSafeHtml(bodyText),
        tone: dto.tone as EmailTone,
        status: 'DRAFT',
        generatedByAi: false,
      },
    });
  }

  async updateDraft(organizationId: string, id: string, dto: z.infer<typeof UpdateDraftSchema>) {
    const existing = await this.prisma.emailDraft.findFirst({ where: { id, organizationId } });
    if (!existing) throw new AppException('NOT_FOUND', 'Email draft not found.', HttpStatus.NOT_FOUND);
    if (existing.status === 'SENT') {
      throw new AppException('DRAFT_ALREADY_SENT', 'Sent emails cannot be modified.', HttpStatus.CONFLICT);
    }

    const nextBody = dto.bodyText ?? existing.bodyText;
    return this.prisma.emailDraft.update({
      where: { id },
      data: {
        ...(dto.recipientEmail ? { recipientEmail: dto.recipientEmail } : {}),
        ...(dto.subject ? { subject: dto.subject } : {}),
        ...(dto.bodyText ? { bodyText: dto.bodyText, bodyHtml: textToSafeHtml(nextBody) } : {}),
        ...(dto.tone ? { tone: dto.tone as EmailTone } : {}),
      },
    });
  }

  async approveAndSend(
    organizationId: string,
    actorId: string,
    id: string,
    dto: z.infer<typeof SendDraftSchema>,
  ) {
    const draft = await this.prisma.emailDraft.findFirst({ where: { id, organizationId } });
    if (!draft) throw new AppException('NOT_FOUND', 'Email draft not found.', HttpStatus.NOT_FOUND);
    if (draft.status === 'SENT') {
      throw new AppException('DRAFT_ALREADY_SENT', 'This email draft has already been sent.', HttpStatus.CONFLICT);
    }

    const finalSubject = dto.subject ?? draft.subject;
    const finalBodyText = dto.bodyText ?? draft.bodyText;
    const finalBodyHtml = textToSafeHtml(finalBodyText);
    const now = new Date();

    await this.prisma.emailDraft.update({
      where: { id: draft.id },
      data: {
        subject: finalSubject,
        bodyText: finalBodyText,
        bodyHtml: finalBodyHtml,
        status: 'APPROVED',
        approvedById: actorId,
        approvedAt: now,
      },
    });

    const mailResult = await this.mailer.sendEmail({
      to: draft.recipientEmail,
      subject: finalSubject,
      text: finalBodyText,
      html: finalBodyHtml,
      organizationId,
      draftId: draft.id,
    });

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.emailDraft.update({
        where: { id: draft.id },
        data: {
          status: 'SENT',
          sentAt: now,
          providerMessageId: mailResult.providerMessageId,
        },
      });

      if (draft.contactId) {
        await tx.contact.updateMany({
          where: { id: draft.contactId, organizationId },
          data: { lastContactedAt: now },
        });
      }

      if (draft.dealId) {
        await tx.deal.updateMany({
          where: { id: draft.dealId, organizationId },
          data: { lastActivityAt: now },
        });
      }

      const activity =
        draft.leadId || draft.contactId || draft.dealId
          ? await tx.activity.create({
              data: {
                organizationId,
                actorId,
                leadId: draft.leadId,
                contactId: draft.contactId,
                dealId: draft.dealId,
                activityType: 'EMAIL_SENT',
                subject: `Sent email: ${finalSubject}`,
                body: finalBodyText,
                metadata: {
                  draftId: draft.id,
                  recipientEmail: draft.recipientEmail,
                  providerMode: mailResult.providerMode,
                  providerMessageId: mailResult.providerMessageId,
                },
              },
            })
          : null;

      return {
        draftId: updated.id,
        status: updated.status,
        approvedById: updated.approvedById,
        approvedAt: updated.approvedAt,
        sentAt: updated.sentAt,
        providerMode: mailResult.providerMode,
        providerMessageId: updated.providerMessageId,
        activityId: activity?.id ?? null,
      };
    });
  }
}

@ApiTags('Emails')
@ApiBearerAuth()
@Controller('emails')
export class EmailsController {
  constructor(private readonly emailsService: EmailsService) {}

  @Get('templates')
  async listTemplates(@CurrentUser() auth: AuthContext, @RequestId() requestId: string) {
    const items = await this.emailsService.listTemplates(auth.organizationId);
    return buildEnvelope(items, requestId);
  }

  @Post('templates')
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async createTemplate(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(CreateTemplateSchema)) dto: ReturnType<typeof CreateTemplateSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const item = await this.emailsService.createTemplate(auth.organizationId, auth.userId, dto);
    return buildEnvelope(item, requestId);
  }

  @Patch('templates/:id')
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async updateTemplate(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateTemplateSchema)) dto: ReturnType<typeof UpdateTemplateSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const item = await this.emailsService.updateTemplate(auth.organizationId, id, dto);
    return buildEnvelope(item, requestId);
  }

  @Get('drafts')
  async listDrafts(
    @CurrentUser() auth: AuthContext,
    @Query('status') status: EmailDraftStatus | undefined,
    @RequestId() requestId: string,
  ) {
    const items = await this.emailsService.listDrafts(auth.organizationId, status);
    return buildEnvelope(items, requestId);
  }

  @Post('drafts')
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async createDraft(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(CreateDraftSchema)) dto: ReturnType<typeof CreateDraftSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const item = await this.emailsService.createDraft(auth.organizationId, auth.userId, dto);
    return buildEnvelope(item, requestId);
  }

  @Patch('drafts/:id')
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async updateDraft(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateDraftSchema)) dto: ReturnType<typeof UpdateDraftSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const item = await this.emailsService.updateDraft(auth.organizationId, id, dto);
    return buildEnvelope(item, requestId);
  }

  @HttpCode(HttpStatus.OK)
  @Post('drafts/:id/send')
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async approveAndSend(
    @CurrentUser() auth: AuthContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(SendDraftSchema)) dto: ReturnType<typeof SendDraftSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const result = await this.emailsService.approveAndSend(auth.organizationId, auth.userId, id, dto);
    return buildEnvelope(result, requestId);
  }
}

@Module({
  controllers: [EmailsController],
  providers: [EmailsService],
  exports: [EmailsService],
})
export class EmailsModule {}
