import { HttpStatus, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';
import type { ContactLifecycle, MembershipRole } from '../../generated/prisma/enums';

export const CreateContactSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().max(40).optional(),
  jobTitle: z.string().trim().max(120).optional(),
  linkedinUrl: z.string().trim().max(255).optional(),
  companyId: z.string().uuid().optional(),
  ownerId: z.string().uuid().optional(),
  lifecycleStage: z.enum(['SUBSCRIBER', 'OPPORTUNITY', 'CUSTOMER', 'EVANGELIST']).default('OPPORTUNITY'),
});

export const UpdateContactSchema = CreateContactSchema.partial();

@Injectable()
export class ContactsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string, params: { page: number; limit: number; search?: string }) {
    const where = {
      organizationId,
      deletedAt: null,
      ...(params.search
        ? {
            OR: [
              { firstName: { contains: params.search, mode: 'insensitive' as const } },
              { lastName: { contains: params.search, mode: 'insensitive' as const } },
              { email: { contains: params.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.contact.findMany({
        where,
        include: {
          company: { select: { id: true, name: true } },
          owner: { select: { id: true, fullName: true } },
          _count: { select: { deals: true, tasks: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.limit,
        take: params.limit,
      }),
      this.prisma.contact.count({ where }),
    ]);

    return { items, total };
  }

  async getById(organizationId: string, id: string) {
    const contact = await this.prisma.contact.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: {
        company: { select: { id: true, name: true, domain: true, industry: true, sizeBand: true } },
        owner: { select: { id: true, fullName: true, email: true } },
        deals: {
          where: { deletedAt: null },
          include: { stage: true },
          orderBy: { createdAt: 'desc' },
        },
        tasks: { orderBy: { dueAt: 'asc' } },
        activities: {
          include: { actor: { select: { id: true, fullName: true } } },
          orderBy: { occurredAt: 'desc' },
          take: 50,
        },
        emailDrafts: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!contact) throw new AppException('NOT_FOUND', 'Contact not found.', HttpStatus.NOT_FOUND);
    return contact;
  }

  async create(organizationId: string, actorId: string, dto: z.infer<typeof CreateContactSchema>) {
    return this.prisma.contact.create({
      data: {
        organizationId,
        ownerId: dto.ownerId ?? actorId,
        companyId: dto.companyId,
        firstName: dto.firstName,
        lastName: dto.lastName,
        email: dto.email.toLowerCase(),
        phone: dto.phone,
        jobTitle: dto.jobTitle,
        linkedinUrl: dto.linkedinUrl,
        lifecycleStage: dto.lifecycleStage as ContactLifecycle,
      },
      include: { company: { select: { id: true, name: true } } },
    });
  }

  async update(organizationId: string, id: string, dto: z.infer<typeof UpdateContactSchema>) {
    const existing = await this.prisma.contact.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!existing) throw new AppException('NOT_FOUND', 'Contact not found.', HttpStatus.NOT_FOUND);
    return this.prisma.contact.update({
      where: { id },
      data: {
        ...dto,
        ...(dto.email ? { email: dto.email.toLowerCase() } : {}),
        ...(dto.lifecycleStage ? { lifecycleStage: dto.lifecycleStage as ContactLifecycle } : {}),
      },
    });
  }

  async softDelete(organizationId: string, actorId: string, actorRole: MembershipRole, id: string) {
    const existing = await this.prisma.contact.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!existing) throw new AppException('NOT_FOUND', 'Contact not found.', HttpStatus.NOT_FOUND);
    if (actorRole === 'REP' && existing.ownerId !== actorId) {
      throw new AppException('INSUFFICIENT_ROLE', 'Sales reps can only delete contacts they own.', HttpStatus.FORBIDDEN);
    }
    await this.prisma.contact.update({ where: { id }, data: { deletedAt: new Date() } });
  }
}
