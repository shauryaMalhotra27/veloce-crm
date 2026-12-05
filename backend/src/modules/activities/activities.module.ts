import { Body, Controller, Get, HttpStatus, Injectable, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { AuthContext, CurrentUser, RequestId, Roles } from '../../common/decorators/auth.decorators';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { buildEnvelope } from '../../common/utils/response.util';
import { PrismaService } from '../../database/prisma.service';
import type { ActivityType } from '../../generated/prisma/enums';

export const ActivityQuerySchema = z.object({
  leadId: z.string().uuid().optional(),
  contactId: z.string().uuid().optional(),
  dealId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const CreateActivitySchema = z
  .object({
    activityType: z.enum(['NOTE', 'CALL_LOGGED']).default('NOTE'),
    subject: z.string().trim().min(1).max(200),
    body: z.string().trim().max(5000).optional(),
    leadId: z.string().uuid().optional(),
    contactId: z.string().uuid().optional(),
    dealId: z.string().uuid().optional(),
    metadata: z.record(z.unknown()).optional(),
  })
  .refine((d) => Boolean(d.leadId || d.contactId || d.dealId), {
    message: 'Activity must reference a Lead, Contact, or Deal.',
    path: ['dealId'],
  });

@Injectable()
export class ActivitiesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string, query: z.infer<typeof ActivityQuerySchema>) {
    return this.prisma.activity.findMany({
      where: {
        organizationId,
        ...(query.leadId ? { leadId: query.leadId } : {}),
        ...(query.contactId ? { contactId: query.contactId } : {}),
        ...(query.dealId ? { dealId: query.dealId } : {}),
      },
      include: {
        actor: { select: { id: true, fullName: true } },
      },
      orderBy: { occurredAt: 'desc' },
      take: query.limit,
    });
  }

  async create(organizationId: string, actorId: string, dto: z.infer<typeof CreateActivitySchema>) {
    const activity = await this.prisma.activity.create({
      data: {
        organizationId,
        actorId,
        leadId: dto.leadId,
        contactId: dto.contactId,
        dealId: dto.dealId,
        activityType: dto.activityType as ActivityType,
        subject: dto.subject,
        body: dto.body,
        metadata: (dto.metadata ?? {}) as object,
      },
      include: {
        actor: { select: { id: true, fullName: true } },
      },
    });

    if (dto.dealId) {
      await this.prisma.deal.updateMany({
        where: { id: dto.dealId, organizationId },
        data: { lastActivityAt: new Date() },
      });
    }

    return activity;
  }
}

@ApiTags('Activities')
@ApiBearerAuth()
@Controller('activities')
export class ActivitiesController {
  constructor(private readonly activitiesService: ActivitiesService) {}

  @Get()
  async list(
    @CurrentUser() auth: AuthContext,
    @Query(new ZodValidationPipe(ActivityQuerySchema, HttpStatus.BAD_REQUEST))
    query: ReturnType<typeof ActivityQuerySchema.parse>,
    @RequestId() requestId: string,
  ) {
    const items = await this.activitiesService.list(auth.organizationId, query);
    return buildEnvelope(items, requestId);
  }

  @Post()
  @Roles('OWNER', 'ADMIN', 'MANAGER', 'REP')
  async create(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(CreateActivitySchema)) dto: ReturnType<typeof CreateActivitySchema.parse>,
    @RequestId() requestId: string,
  ) {
    const item = await this.activitiesService.create(auth.organizationId, auth.userId, dto);
    return buildEnvelope(item, requestId);
  }
}
