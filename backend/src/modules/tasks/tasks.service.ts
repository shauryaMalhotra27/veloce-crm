import { HttpStatus, Injectable, OnModuleInit } from '@nestjs/common';
import { z } from 'zod';
import { AppException } from '../../common/errors/app.exception';
import { logger } from '../../common/logger';
import { PrismaService } from '../../database/prisma.service';
import { QueueService } from '../../infrastructure/queue/queue.port';
import type { MembershipRole, TaskPriority, TaskStatus, TaskType } from '../../generated/prisma/enums';

export const TaskQuerySchema = z.object({
  bucket: z.enum(['overdue', 'today', 'upcoming', 'completed', 'all']).default('all'),
  assigneeId: z.string().uuid().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  dealId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
  contactId: z.string().uuid().optional(),
});

export const CreateTaskSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    description: z.string().trim().max(2000).optional(),
    taskType: z.enum(['CALL', 'EMAIL', 'MEETING', 'FOLLOW_UP', 'DEMO', 'OTHER']).default('FOLLOW_UP'),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
    dueAt: z.string().datetime(),
    reminderAt: z.string().datetime().optional(),
    assigneeId: z.string().uuid().optional(),
    leadId: z.string().uuid().optional(),
    contactId: z.string().uuid().optional(),
    dealId: z.string().uuid().optional(),
  })
  .refine((d) => Boolean(d.leadId || d.contactId || d.dealId), {
    message: 'Task must be linked to at least one Lead, Contact, or Deal.',
    path: ['dealId'],
  });

export const UpdateTaskSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  description: z.string().trim().max(2000).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  status: z.enum(['TODO', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
  dueAt: z.string().datetime().optional(),
  reminderAt: z.string().datetime().nullable().optional(),
});

@Injectable()
export class TasksService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queueService: QueueService,
  ) {}

  onModuleInit(): void {
    this.queueService.registerHandler<{ organizationId?: string }>('task-reminder-sweep', async (payload) => {
      await this.sweepPendingReminders(payload?.organizationId);
    });
  }

  async sweepPendingReminders(organizationId?: string): Promise<number> {
    const now = new Date();
    const dueReminders = await this.prisma.task.findMany({
      where: {
        ...(organizationId ? { organizationId } : {}),
        reminderAt: { lte: now },
        reminderSentAt: null,
        status: { in: ['TODO', 'IN_PROGRESS'] },
      },
      take: 50,
    });

    for (const t of dueReminders) {
      await this.prisma.task.update({
        where: { id: t.id },
        data: { reminderSentAt: now },
      });
      logger.info({ taskId: t.id, organizationId: t.organizationId }, 'Dispatched follow-up task reminder');
    }

    return dueReminders.length;
  }

  async list(organizationId: string, query: z.infer<typeof TaskQuerySchema>) {
    const now = new Date();
    const startOfToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const endOfToday = new Date(startOfToday.getTime() + 24 * 60 * 60 * 1000);

    let bucketFilter: Record<string, unknown> = {};
    if (query.bucket === 'overdue') {
      bucketFilter = { dueAt: { lt: now }, status: { in: ['TODO', 'IN_PROGRESS'] } };
    } else if (query.bucket === 'today') {
      bucketFilter = { dueAt: { gte: startOfToday, lt: endOfToday }, status: { in: ['TODO', 'IN_PROGRESS'] } };
    } else if (query.bucket === 'upcoming') {
      bucketFilter = { dueAt: { gte: endOfToday }, status: { in: ['TODO', 'IN_PROGRESS'] } };
    } else if (query.bucket === 'completed') {
      bucketFilter = { status: 'COMPLETED' };
    }

    return this.prisma.task.findMany({
      where: {
        organizationId,
        ...bucketFilter,
        ...(query.assigneeId ? { assigneeId: query.assigneeId } : {}),
        ...(query.priority ? { priority: query.priority as TaskPriority } : {}),
        ...(query.dealId ? { dealId: query.dealId } : {}),
        ...(query.leadId ? { leadId: query.leadId } : {}),
        ...(query.contactId ? { contactId: query.contactId } : {}),
      },
      include: {
        assignee: { select: { id: true, fullName: true } },
        lead: { select: { id: true, firstName: true, lastName: true } },
        contact: { select: { id: true, firstName: true, lastName: true } },
        deal: { select: { id: true, title: true } },
      },
      orderBy: [{ dueAt: 'asc' }],
    });
  }

  async create(organizationId: string, actorId: string, dto: z.infer<typeof CreateTaskSchema>) {
    return this.prisma.task.create({
      data: {
        organizationId,
        assigneeId: dto.assigneeId ?? actorId,
        createdById: actorId,
        leadId: dto.leadId,
        contactId: dto.contactId,
        dealId: dto.dealId,
        title: dto.title,
        description: dto.description,
        taskType: dto.taskType as TaskType,
        priority: dto.priority as TaskPriority,
        dueAt: new Date(dto.dueAt),
        reminderAt: dto.reminderAt ? new Date(dto.reminderAt) : undefined,
      },
      include: {
        assignee: { select: { id: true, fullName: true } },
        lead: { select: { id: true, firstName: true, lastName: true } },
        contact: { select: { id: true, firstName: true, lastName: true } },
        deal: { select: { id: true, title: true } },
      },
    });
  }

  async update(organizationId: string, actorId: string, id: string, dto: z.infer<typeof UpdateTaskSchema>) {
    const existing = await this.prisma.task.findFirst({ where: { id, organizationId } });
    if (!existing) throw new AppException('NOT_FOUND', 'Task not found.', HttpStatus.NOT_FOUND);

    const completing = dto.status === 'COMPLETED' && existing.status !== 'COMPLETED';

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.task.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.priority !== undefined ? { priority: dto.priority as TaskPriority } : {}),
          ...(dto.status !== undefined ? { status: dto.status as TaskStatus } : {}),
          ...(dto.dueAt !== undefined ? { dueAt: new Date(dto.dueAt) } : {}),
          ...(dto.reminderAt !== undefined ? { reminderAt: dto.reminderAt ? new Date(dto.reminderAt) : null } : {}),
          ...(completing ? { completedAt: new Date() } : {}),
        },
        include: {
          assignee: { select: { id: true, fullName: true } },
          lead: { select: { id: true, firstName: true, lastName: true } },
          contact: { select: { id: true, firstName: true, lastName: true } },
          deal: { select: { id: true, title: true } },
        },
      });

      if (completing) {
        await tx.activity.create({
          data: {
            organizationId,
            actorId,
            leadId: existing.leadId,
            contactId: existing.contactId,
            dealId: existing.dealId,
            activityType: 'TASK_COMPLETED',
            subject: `Completed task: ${existing.title}`,
          },
        });
      }

      return updated;
    });
  }

  async remove(organizationId: string, actorId: string, actorRole: MembershipRole, id: string) {
    const existing = await this.prisma.task.findFirst({ where: { id, organizationId } });
    if (!existing) throw new AppException('NOT_FOUND', 'Task not found.', HttpStatus.NOT_FOUND);
    if (actorRole === 'REP' && existing.assigneeId !== actorId && existing.createdById !== actorId) {
      throw new AppException('INSUFFICIENT_ROLE', 'Sales reps can only delete their own tasks.', HttpStatus.FORBIDDEN);
    }
    await this.prisma.task.delete({ where: { id } });
  }
}
