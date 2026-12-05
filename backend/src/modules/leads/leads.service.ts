import { HttpStatus, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';
import type { AiScoreTier, LeadSource, LeadStatus, MembershipRole } from '../../generated/prisma/enums';

export const LeadListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().optional(),
  status: z.enum(['NEW', 'CONTACTED', 'QUALIFIED', 'UNQUALIFIED', 'CONVERTED']).optional(),
  aiScoreTier: z.enum(['HOT', 'WARM', 'COLD']).optional(),
  source: z.enum(['WEB_FORM', 'CSV_IMPORT', 'REFERRAL', 'LINKEDIN', 'OUTBOUND', 'MANUAL']).optional(),
  ownerId: z.string().uuid().optional(),
  sort: z.enum(['-aiScore', 'aiScore', '-createdAt', 'createdAt', '-estimatedValueCents']).default('-createdAt'),
});

export const CreateLeadSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().max(40).optional(),
  jobTitle: z.string().trim().max(120).optional(),
  companyNameRaw: z.string().trim().max(160).optional(),
  companyId: z.string().uuid().optional(),
  source: z.enum(['WEB_FORM', 'CSV_IMPORT', 'REFERRAL', 'LINKEDIN', 'OUTBOUND', 'MANUAL']).default('MANUAL'),
  status: z.enum(['NEW', 'CONTACTED', 'QUALIFIED', 'UNQUALIFIED']).default('NEW'),
  estimatedValueCents: z.coerce.number().int().min(0).default(0),
  tags: z.array(z.string().trim().max(40)).max(20).optional(),
  ownerId: z.string().uuid().optional(),
  allowDuplicate: z.boolean().optional(),
});

export const UpdateLeadSchema = CreateLeadSchema.partial().omit({ allowDuplicate: true });

export const ConvertLeadSchema = z.object({
  createDeal: z.boolean().default(true),
  dealTitle: z.string().trim().min(2).max(160).optional(),
  dealAmountCents: z.coerce.number().int().min(0).optional(),
  pipelineId: z.string().uuid().optional(),
  stageId: z.string().uuid().optional(),
  expectedCloseDate: z.string().optional(),
});

@Injectable()
export class LeadsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string, query: z.infer<typeof LeadListQuerySchema>) {
    const where = {
      organizationId,
      deletedAt: null,
      ...(query.status ? { status: query.status as LeadStatus } : {}),
      ...(query.aiScoreTier ? { aiScoreTier: query.aiScoreTier as AiScoreTier } : {}),
      ...(query.source ? { source: query.source as LeadSource } : {}),
      ...(query.ownerId ? { ownerId: query.ownerId } : {}),
      ...(query.search
        ? {
            OR: [
              { firstName: { contains: query.search, mode: 'insensitive' as const } },
              { lastName: { contains: query.search, mode: 'insensitive' as const } },
              { email: { contains: query.search, mode: 'insensitive' as const } },
              { companyNameRaw: { contains: query.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const orderBy =
      query.sort === '-aiScore'
        ? [{ aiScore: { sort: 'desc' as const, nulls: 'last' as const } }, { createdAt: 'desc' as const }]
        : query.sort === 'aiScore'
          ? [{ aiScore: { sort: 'asc' as const, nulls: 'last' as const } }]
          : query.sort === 'createdAt'
            ? [{ createdAt: 'asc' as const }]
            : query.sort === '-estimatedValueCents'
              ? [{ estimatedValueCents: 'desc' as const }]
              : [{ createdAt: 'desc' as const }];

    const [items, total] = await Promise.all([
      this.prisma.lead.findMany({
        where,
        include: {
          owner: { select: { id: true, fullName: true, email: true } },
          company: { select: { id: true, name: true } },
        },
        orderBy,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.lead.count({ where }),
    ]);

    return { items, total };
  }

  async getById(organizationId: string, id: string) {
    const lead = await this.prisma.lead.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: {
        owner: { select: { id: true, fullName: true, email: true } },
        company: { select: { id: true, name: true, domain: true, industry: true, sizeBand: true } },
        tasks: { orderBy: { dueAt: 'asc' } },
        activities: {
          include: { actor: { select: { id: true, fullName: true } } },
          orderBy: { occurredAt: 'desc' },
          take: 50,
        },
        emailDrafts: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!lead) throw new AppException('NOT_FOUND', 'Lead not found.', HttpStatus.NOT_FOUND);
    return lead;
  }

  async create(organizationId: string, actorId: string, dto: z.infer<typeof CreateLeadSchema>) {
    const [subscription, currentLeadCount] = await Promise.all([
      this.prisma.subscription.findUnique({ where: { organizationId } }),
      this.prisma.lead.count({ where: { organizationId, deletedAt: null } }),
    ]);
    const leadLimit = subscription?.leadLimit ?? 500;
    if (currentLeadCount >= leadLimit) {
      throw new AppException(
        'PLAN_LEAD_LIMIT_REACHED',
        `Lead limit (${leadLimit}) reached for current plan. Upgrade to add more leads.`,
        HttpStatus.PAYMENT_REQUIRED,
      );
    }

    const dup = await this.prisma.lead.findFirst({
      where: { organizationId, email: dto.email.toLowerCase(), deletedAt: null },
    });
    if (dup && !dto.allowDuplicate) {
      throw new AppException('DUPLICATE_LEAD_EMAIL', 'A lead with this email already exists.', HttpStatus.CONFLICT, [
        { field: 'email', issue: 'Duplicate email in workspace' },
      ]);
    }

    return this.prisma.lead.create({
      data: {
        organizationId,
        ownerId: dto.ownerId ?? actorId,
        companyId: dto.companyId,
        firstName: dto.firstName,
        lastName: dto.lastName,
        email: dto.email.toLowerCase(),
        phone: dto.phone,
        jobTitle: dto.jobTitle,
        companyNameRaw: dto.companyNameRaw,
        source: dto.source as LeadSource,
        status: dto.status as LeadStatus,
        estimatedValueCents: dto.estimatedValueCents,
        tags: dto.tags ?? [],
      },
      include: {
        owner: { select: { id: true, fullName: true, email: true } },
        company: { select: { id: true, name: true } },
      },
    });
  }

  async update(
    organizationId: string,
    actorId: string,
    actorRole: MembershipRole,
    id: string,
    dto: z.infer<typeof UpdateLeadSchema>,
  ) {
    const existing = await this.prisma.lead.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!existing) throw new AppException('NOT_FOUND', 'Lead not found.', HttpStatus.NOT_FOUND);

    if (dto.ownerId && dto.ownerId !== existing.ownerId && !['OWNER', 'ADMIN', 'MANAGER'].includes(actorRole)) {
      throw new AppException('INSUFFICIENT_ROLE', 'Only managers or admins can reassign leads.', HttpStatus.FORBIDDEN);
    }

    return this.prisma.lead.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.email ? { email: dto.email.toLowerCase() } : {}),
        ...(dto.source ? { source: dto.source as LeadSource } : {}),
        ...(dto.status ? { status: dto.status as LeadStatus } : {}),
      },
    });
  }

  async softDelete(organizationId: string, actorId: string, actorRole: MembershipRole, id: string) {
    const existing = await this.prisma.lead.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!existing) throw new AppException('NOT_FOUND', 'Lead not found.', HttpStatus.NOT_FOUND);

    if (actorRole === 'REP' && existing.ownerId !== actorId) {
      throw new AppException('INSUFFICIENT_ROLE', 'Sales reps can only delete leads they own.', HttpStatus.FORBIDDEN);
    }

    await this.prisma.lead.update({ where: { id }, data: { deletedAt: new Date() } });
  }

  async convert(organizationId: string, actorId: string, id: string, dto: z.infer<typeof ConvertLeadSchema>) {
    const lead = await this.prisma.lead.findFirst({
      where: { id, organizationId, deletedAt: null },
    });
    if (!lead) throw new AppException('NOT_FOUND', 'Lead not found.', HttpStatus.NOT_FOUND);
    if (lead.status === 'CONVERTED') {
      throw new AppException('LEAD_ALREADY_CONVERTED', 'Lead has already been converted.', HttpStatus.CONFLICT);
    }

    return this.prisma.$transaction(async (tx) => {
      let companyId = lead.companyId;
      let companyRecord = companyId
        ? await tx.company.findFirst({ where: { id: companyId, organizationId, deletedAt: null } })
        : null;

      if (!companyRecord && lead.companyNameRaw) {
        companyRecord = await tx.company.findFirst({
          where: { organizationId, name: { equals: lead.companyNameRaw, mode: 'insensitive' }, deletedAt: null },
        });
        if (!companyRecord) {
          companyRecord = await tx.company.create({
            data: {
              organizationId,
              ownerId: lead.ownerId ?? actorId,
              name: lead.companyNameRaw,
            },
          });
        }
        companyId = companyRecord.id;
      }

      let contact = await tx.contact.findFirst({
        where: { organizationId, email: lead.email.toLowerCase(), deletedAt: null },
      });

      if (!contact) {
        contact = await tx.contact.create({
          data: {
            organizationId,
            companyId: companyId ?? undefined,
            ownerId: lead.ownerId ?? actorId,
            firstName: lead.firstName,
            lastName: lead.lastName,
            email: lead.email.toLowerCase(),
            phone: lead.phone,
            jobTitle: lead.jobTitle,
            lifecycleStage: dto.createDeal ? 'OPPORTUNITY' : 'SUBSCRIBER',
          },
        });
      }

      let deal = null;
      if (dto.createDeal) {
        const pipeline = dto.pipelineId
          ? await tx.pipeline.findFirst({
              where: { id: dto.pipelineId, organizationId },
              include: { stages: { orderBy: { position: 'asc' } } },
            })
          : await tx.pipeline.findFirst({
              where: { organizationId, isDefault: true },
              include: { stages: { orderBy: { position: 'asc' } } },
            });

        if (!pipeline || pipeline.stages.length === 0) {
          throw new AppException('PIPELINE_NOT_FOUND', 'No sales pipeline configured for workspace.', HttpStatus.UNPROCESSABLE_ENTITY);
        }

        const stage = dto.stageId
          ? pipeline.stages.find((s) => s.id === dto.stageId)
          : pipeline.stages[1] ?? pipeline.stages[0];

        if (!stage) {
          throw new AppException('STAGE_NOT_FOUND', 'Selected stage does not belong to pipeline.', HttpStatus.UNPROCESSABLE_ENTITY);
        }

        const maxPos = await tx.deal.aggregate({
          where: { organizationId, stageId: stage.id, deletedAt: null },
          _max: { positionInStage: true },
        });

        deal = await tx.deal.create({
          data: {
            organizationId,
            pipelineId: pipeline.id,
            stageId: stage.id,
            companyId: companyId ?? undefined,
            primaryContactId: contact.id,
            ownerId: lead.ownerId ?? actorId,
            title: dto.dealTitle ?? `${companyRecord?.name ?? `${lead.firstName} ${lead.lastName}`} — Opportunity`,
            amountCents: dto.dealAmountCents ?? lead.estimatedValueCents,
            probability: stage.winProbability,
            expectedCloseDate: dto.expectedCloseDate ? new Date(dto.expectedCloseDate) : undefined,
            status: stage.isWonStage ? 'WON' : stage.isLostStage ? 'LOST' : 'OPEN',
            positionInStage: (maxPos._max.positionInStage ?? -1) + 1,
          },
        });
      }

      await tx.activity.updateMany({
        where: { organizationId, leadId: lead.id },
        data: {
          contactId: contact.id,
          ...(deal ? { dealId: deal.id } : {}),
        },
      });

      await tx.task.updateMany({
        where: { organizationId, leadId: lead.id },
        data: {
          contactId: contact.id,
          ...(deal ? { dealId: deal.id } : {}),
        },
      });

      await tx.lead.update({
        where: { id: lead.id },
        data: {
          status: 'CONVERTED',
          companyId: companyId ?? undefined,
          convertedContactId: contact.id,
          convertedDealId: deal?.id,
          convertedAt: new Date(),
        },
      });

      await tx.activity.create({
        data: {
          organizationId,
          actorId,
          leadId: lead.id,
          contactId: contact.id,
          dealId: deal?.id,
          activityType: 'LEAD_CONVERTED',
          subject: `Converted lead ${lead.firstName} ${lead.lastName}`,
          body: deal ? `Created Contact and Deal "${deal.title}".` : 'Created Contact from lead.',
        },
      });

      return {
        leadId: lead.id,
        leadStatus: 'CONVERTED',
        company: companyRecord
          ? { ...companyRecord, annualRevenueCents: companyRecord.annualRevenueCents !== null ? Number(companyRecord.annualRevenueCents) : null }
          : null,
        contact,
        deal,
      };
    });
  }
}
