import { HttpStatus, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';
import type { DealStatus, MembershipRole } from '../../generated/prisma/enums';

export const DealListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  pipelineId: z.string().uuid().optional(),
  stageId: z.string().uuid().optional(),
  status: z.enum(['OPEN', 'WON', 'LOST']).optional(),
  ownerId: z.string().uuid().optional(),
  minAmountCents: z.coerce.number().int().min(0).optional(),
  search: z.string().trim().optional(),
});

export const CreateDealSchema = z.object({
  title: z.string().trim().min(2).max(160),
  pipelineId: z.string().uuid().optional(),
  stageId: z.string().uuid().optional(),
  companyId: z.string().uuid().optional(),
  primaryContactId: z.string().uuid().optional(),
  ownerId: z.string().uuid().optional(),
  amountCents: z.coerce.number().int().min(0).default(0),
  currency: z.string().trim().length(3).toUpperCase().default('USD'),
  probability: z.coerce.number().int().min(0).max(100).optional(),
  expectedCloseDate: z.string().optional(),
});

export const UpdateDealSchema = CreateDealSchema.partial().extend({
  lostReason: z.string().trim().max(160).optional(),
});

export const MoveDealStageSchema = z.object({
  stageId: z.string().uuid(),
  positionInStage: z.coerce.number().int().min(0).default(0),
  lostReason: z.string().trim().min(1).max(160).optional(),
});

export function computeWeightedAmountCents(amountCents: number, probability: number): number {
  return Math.round((amountCents * probability) / 100);
}

@Injectable()
export class DealsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string, query: z.infer<typeof DealListQuerySchema>) {
    const where = {
      organizationId,
      deletedAt: null,
      ...(query.pipelineId ? { pipelineId: query.pipelineId } : {}),
      ...(query.stageId ? { stageId: query.stageId } : {}),
      ...(query.status ? { status: query.status as DealStatus } : {}),
      ...(query.ownerId ? { ownerId: query.ownerId } : {}),
      ...(query.minAmountCents !== undefined ? { amountCents: { gte: query.minAmountCents } } : {}),
      ...(query.search ? { title: { contains: query.search, mode: 'insensitive' as const } } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.deal.findMany({
        where,
        include: {
          stage: true,
          company: { select: { id: true, name: true } },
          primaryContact: { select: { id: true, firstName: true, lastName: true, email: true } },
          owner: { select: { id: true, fullName: true } },
        },
        orderBy: [{ updatedAt: 'desc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.deal.count({ where }),
    ]);

    return { items, total };
  }

  async getBoard(organizationId: string, params: { pipelineId?: string; ownerId?: string; search?: string }) {
    const pipeline = params.pipelineId
      ? await this.prisma.pipeline.findFirst({
          where: { id: params.pipelineId, organizationId },
          include: { stages: { orderBy: { position: 'asc' } } },
        })
      : await this.prisma.pipeline.findFirst({
          where: { organizationId, isDefault: true },
          include: { stages: { orderBy: { position: 'asc' } } },
        });

    if (!pipeline) throw new AppException('NOT_FOUND', 'Pipeline not found.', HttpStatus.NOT_FOUND);

    const deals = await this.prisma.deal.findMany({
      where: {
        organizationId,
        pipelineId: pipeline.id,
        deletedAt: null,
        ...(params.ownerId ? { ownerId: params.ownerId } : {}),
        ...(params.search ? { title: { contains: params.search, mode: 'insensitive' as const } } : {}),
      },
      include: {
        company: { select: { id: true, name: true } },
        primaryContact: { select: { id: true, firstName: true, lastName: true, email: true } },
        owner: { select: { id: true, fullName: true } },
      },
      orderBy: [{ positionInStage: 'asc' }, { updatedAt: 'desc' }],
    });

    const columns = pipeline.stages.map((stage) => {
      const stageDeals = deals.filter((d) => d.stageId === stage.id);
      const totalAmountCents = stageDeals.reduce((sum, d) => sum + d.amountCents, 0);
      const weightedAmountCents = stageDeals.reduce(
        (sum, d) => sum + computeWeightedAmountCents(d.amountCents, d.probability),
        0,
      );
      return {
        stage,
        dealCount: stageDeals.length,
        totalAmountCents,
        weightedAmountCents,
        deals: stageDeals,
      };
    });

    const totalOpenPipelineCents = deals
      .filter((d) => d.status === 'OPEN')
      .reduce((sum, d) => sum + d.amountCents, 0);
    const totalWeightedForecastCents = deals
      .filter((d) => d.status === 'OPEN')
      .reduce((sum, d) => sum + computeWeightedAmountCents(d.amountCents, d.probability), 0);

    return {
      pipeline: { id: pipeline.id, name: pipeline.name },
      summary: {
        totalDeals: deals.length,
        totalOpenPipelineCents,
        totalWeightedForecastCents,
      },
      columns,
    };
  }

  async getById(organizationId: string, id: string) {
    const deal = await this.prisma.deal.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: {
        pipeline: { include: { stages: { orderBy: { position: 'asc' } } } },
        stage: true,
        company: { select: { id: true, name: true, domain: true, industry: true, sizeBand: true } },
        primaryContact: true,
        owner: { select: { id: true, fullName: true, email: true } },
        tasks: {
          include: { assignee: { select: { id: true, fullName: true } } },
          orderBy: { dueAt: 'asc' },
        },
        activities: {
          include: { actor: { select: { id: true, fullName: true } } },
          orderBy: { occurredAt: 'desc' },
          take: 50,
        },
        emailDrafts: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!deal) throw new AppException('NOT_FOUND', 'Deal not found.', HttpStatus.NOT_FOUND);
    return deal;
  }

  async create(organizationId: string, actorId: string, dto: z.infer<typeof CreateDealSchema>) {
    const pipeline = dto.pipelineId
      ? await this.prisma.pipeline.findFirst({
          where: { id: dto.pipelineId, organizationId },
          include: { stages: { orderBy: { position: 'asc' } } },
        })
      : await this.prisma.pipeline.findFirst({
          where: { organizationId, isDefault: true },
          include: { stages: { orderBy: { position: 'asc' } } },
        });
    if (!pipeline || pipeline.stages.length === 0) {
      throw new AppException('PIPELINE_NOT_FOUND', 'No pipeline found for workspace.', HttpStatus.UNPROCESSABLE_ENTITY);
    }

    const stage = dto.stageId
      ? pipeline.stages.find((s) => s.id === dto.stageId)
      : pipeline.stages[0];
    if (!stage) {
      throw new AppException('STAGE_NOT_FOUND', 'Stage does not belong to pipeline.', HttpStatus.UNPROCESSABLE_ENTITY);
    }

    const maxPos = await this.prisma.deal.aggregate({
      where: { organizationId, stageId: stage.id, deletedAt: null },
      _max: { positionInStage: true },
    });

    return this.prisma.deal.create({
      data: {
        organizationId,
        pipelineId: pipeline.id,
        stageId: stage.id,
        companyId: dto.companyId,
        primaryContactId: dto.primaryContactId,
        ownerId: dto.ownerId ?? actorId,
        title: dto.title,
        amountCents: dto.amountCents,
        currency: dto.currency,
        probability: dto.probability ?? stage.winProbability,
        expectedCloseDate: dto.expectedCloseDate ? new Date(dto.expectedCloseDate) : undefined,
        status: stage.isWonStage ? 'WON' : stage.isLostStage ? 'LOST' : 'OPEN',
        actualCloseDate: stage.isWonStage || stage.isLostStage ? new Date() : undefined,
        positionInStage: (maxPos._max.positionInStage ?? -1) + 1,
      },
      include: {
        stage: true,
        company: { select: { id: true, name: true } },
        primaryContact: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  async update(organizationId: string, id: string, dto: z.infer<typeof UpdateDealSchema>) {
    const existing = await this.prisma.deal.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!existing) throw new AppException('NOT_FOUND', 'Deal not found.', HttpStatus.NOT_FOUND);

    return this.prisma.deal.update({
      where: { id },
      data: {
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.companyId !== undefined ? { companyId: dto.companyId } : {}),
        ...(dto.primaryContactId !== undefined ? { primaryContactId: dto.primaryContactId } : {}),
        ...(dto.ownerId !== undefined ? { ownerId: dto.ownerId } : {}),
        ...(dto.amountCents !== undefined ? { amountCents: dto.amountCents } : {}),
        ...(dto.currency !== undefined ? { currency: dto.currency } : {}),
        ...(dto.probability !== undefined ? { probability: dto.probability } : {}),
        ...(dto.expectedCloseDate !== undefined
          ? { expectedCloseDate: dto.expectedCloseDate ? new Date(dto.expectedCloseDate) : null }
          : {}),
        ...(dto.lostReason !== undefined ? { lostReason: dto.lostReason } : {}),
      },
      include: { stage: true },
    });
  }

  async moveStage(organizationId: string, actorId: string, id: string, dto: z.infer<typeof MoveDealStageSchema>) {
    const deal = await this.prisma.deal.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: { stage: true },
    });
    if (!deal) throw new AppException('NOT_FOUND', 'Deal not found.', HttpStatus.NOT_FOUND);

    const targetStage = await this.prisma.pipelineStage.findFirst({
      where: { id: dto.stageId, organizationId, pipelineId: deal.pipelineId },
    });
    if (!targetStage) {
      throw new AppException('STAGE_NOT_FOUND', 'Target stage not found in pipeline.', HttpStatus.NOT_FOUND);
    }

    if (targetStage.isLostStage && (!dto.lostReason || dto.lostReason.trim().length === 0)) {
      throw new AppException(
        'LOST_REASON_REQUIRED',
        'A lostReason is required when moving a deal to a Closed Lost stage.',
        HttpStatus.UNPROCESSABLE_ENTITY,
        [{ field: 'lostReason', issue: 'Required for Closed Lost stage transitions' }],
      );
    }

    const nextStatus: DealStatus = targetStage.isWonStage
      ? 'WON'
      : targetStage.isLostStage
        ? 'LOST'
        : 'OPEN';

    return this.prisma.$transaction(async (tx) => {
      const targetDeals = await tx.deal.findMany({
        where: {
          organizationId,
          stageId: targetStage.id,
          deletedAt: null,
          id: { not: deal.id },
        },
        orderBy: { positionInStage: 'asc' },
        select: { id: true },
      });

      const clampedPos = Math.min(dto.positionInStage, targetDeals.length);
      targetDeals.splice(clampedPos, 0, { id: deal.id });

      for (let idx = 0; idx < targetDeals.length; idx++) {
        if (targetDeals[idx].id === deal.id) {
          await tx.deal.update({
            where: { id: deal.id },
            data: {
              stageId: targetStage.id,
              positionInStage: idx,
              probability: targetStage.winProbability,
              status: nextStatus,
              lostReason: targetStage.isLostStage ? dto.lostReason : null,
              actualCloseDate: nextStatus === 'OPEN' ? null : new Date(),
              lastActivityAt: new Date(),
            },
          });
        } else {
          await tx.deal.update({
            where: { id: targetDeals[idx].id },
            data: { positionInStage: idx },
          });
        }
      }

      if (deal.stageId !== targetStage.id) {
        await tx.activity.create({
          data: {
            organizationId,
            actorId,
            dealId: deal.id,
            contactId: deal.primaryContactId,
            activityType: 'STAGE_CHANGED',
            subject: `Moved "${deal.title}" from ${deal.stage.name} to ${targetStage.name}`,
            body: dto.lostReason ? `Lost reason: ${dto.lostReason}` : undefined,
            metadata: {
              fromStageId: deal.stageId,
              fromStageName: deal.stage.name,
              toStageId: targetStage.id,
              toStageName: targetStage.name,
              status: nextStatus,
            },
          },
        });
      }

      return tx.deal.findUnique({
        where: { id: deal.id },
        include: {
          stage: true,
          company: { select: { id: true, name: true } },
          primaryContact: { select: { id: true, firstName: true, lastName: true } },
          owner: { select: { id: true, fullName: true } },
        },
      });
    });
  }

  async softDelete(organizationId: string, actorId: string, actorRole: MembershipRole, id: string) {
    const existing = await this.prisma.deal.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!existing) throw new AppException('NOT_FOUND', 'Deal not found.', HttpStatus.NOT_FOUND);
    if (actorRole === 'REP' && existing.ownerId !== actorId) {
      throw new AppException('INSUFFICIENT_ROLE', 'Sales reps can only delete deals they own.', HttpStatus.FORBIDDEN);
    }
    await this.prisma.deal.update({ where: { id }, data: { deletedAt: new Date() } });
  }
}
