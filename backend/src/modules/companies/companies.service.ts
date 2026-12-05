import { HttpStatus, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';

export const CreateCompanySchema = z.object({
  name: z.string().trim().min(1).max(160),
  domain: z.string().trim().max(160).optional(),
  industry: z.string().trim().max(80).optional(),
  sizeBand: z.string().trim().max(40).optional(),
  annualRevenueCents: z.coerce.number().int().min(0).optional(),
  website: z.string().trim().max(255).optional(),
  city: z.string().trim().max(80).optional(),
  country: z.string().trim().max(80).optional(),
  ownerId: z.string().uuid().optional(),
});

export const UpdateCompanySchema = CreateCompanySchema.partial();

@Injectable()
export class CompaniesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string, params: { page: number; limit: number; search?: string }) {
    const where = {
      organizationId,
      deletedAt: null,
      ...(params.search
        ? {
            OR: [
              { name: { contains: params.search, mode: 'insensitive' as const } },
              { domain: { contains: params.search, mode: 'insensitive' as const } },
              { industry: { contains: params.search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.company.findMany({
        where,
        include: {
          owner: { select: { id: true, fullName: true, email: true } },
          deals: {
            where: { deletedAt: null },
            select: { amountCents: true, status: true },
          },
          _count: { select: { contacts: true, leads: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (params.page - 1) * params.limit,
        take: params.limit,
      }),
      this.prisma.company.count({ where }),
    ]);

    const mapped = items.map((c) => {
      const openPipelineValueCents = c.deals
        .filter((d) => d.status === 'OPEN')
        .reduce((sum, d) => sum + d.amountCents, 0);
      const wonRevenueCents = c.deals
        .filter((d) => d.status === 'WON')
        .reduce((sum, d) => sum + d.amountCents, 0);
      return {
        ...c,
        annualRevenueCents: c.annualRevenueCents !== null ? Number(c.annualRevenueCents) : null,
        openPipelineValueCents,
        wonRevenueCents,
        dealCount: c.deals.length,
      };
    });

    return { items: mapped, total };
  }

  async getById(organizationId: string, id: string) {
    const company = await this.prisma.company.findFirst({
      where: { id, organizationId, deletedAt: null },
      include: {
        owner: { select: { id: true, fullName: true, email: true } },
        contacts: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' } },
        deals: {
          where: { deletedAt: null },
          include: { stage: true, primaryContact: { select: { id: true, firstName: true, lastName: true } } },
          orderBy: { createdAt: 'desc' },
        },
        leads: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' } },
      },
    });
    if (!company) throw new AppException('NOT_FOUND', 'Company not found.', HttpStatus.NOT_FOUND);
    return {
      ...company,
      annualRevenueCents: company.annualRevenueCents !== null ? Number(company.annualRevenueCents) : null,
    };
  }

  async create(organizationId: string, actorId: string, dto: z.infer<typeof CreateCompanySchema>) {
    const company = await this.prisma.company.create({
      data: {
        organizationId,
        ownerId: dto.ownerId ?? actorId,
        name: dto.name,
        domain: dto.domain?.toLowerCase(),
        industry: dto.industry,
        sizeBand: dto.sizeBand,
        annualRevenueCents: dto.annualRevenueCents !== undefined ? BigInt(dto.annualRevenueCents) : undefined,
        website: dto.website,
        city: dto.city,
        country: dto.country,
      },
    });
    return {
      ...company,
      annualRevenueCents: company.annualRevenueCents !== null ? Number(company.annualRevenueCents) : null,
    };
  }

  async update(organizationId: string, id: string, dto: z.infer<typeof UpdateCompanySchema>) {
    const existing = await this.prisma.company.findFirst({ where: { id, organizationId, deletedAt: null } });
    if (!existing) throw new AppException('NOT_FOUND', 'Company not found.', HttpStatus.NOT_FOUND);
    const updated = await this.prisma.company.update({
      where: { id },
      data: {
        ...dto,
        domain: dto.domain?.toLowerCase(),
        annualRevenueCents: dto.annualRevenueCents !== undefined ? BigInt(dto.annualRevenueCents) : undefined,
      },
    });
    return {
      ...updated,
      annualRevenueCents: updated.annualRevenueCents !== null ? Number(updated.annualRevenueCents) : null,
    };
  }
}
