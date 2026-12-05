import { HttpStatus, Injectable } from '@nestjs/common';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';
import type { MembershipRole } from '../../generated/prisma/enums';

export const UpdateOrgSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  billingEmail: z.string().trim().email().toLowerCase().optional(),
  defaultCurrency: z.string().trim().length(3).toUpperCase().optional(),
  timezone: z.string().trim().min(2).max(64).optional(),
});

export const InviteMemberSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  fullName: z.string().trim().min(2).max(120).optional(),
  role: z.enum(['ADMIN', 'MANAGER', 'REP', 'VIEWER']).default('REP'),
});

export const UpdateMemberRoleSchema = z.object({
  role: z.enum(['OWNER', 'ADMIN', 'MANAGER', 'REP', 'VIEWER']),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
});

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async getOrganization(organizationId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      include: { subscription: true },
    });
    if (!org) throw new AppException('NOT_FOUND', 'Organization not found.', HttpStatus.NOT_FOUND);
    const [seatCount, leadCount, dealCount] = await Promise.all([
      this.prisma.membership.count({ where: { organizationId, status: { in: ['ACTIVE', 'INVITED'] } } }),
      this.prisma.lead.count({ where: { organizationId, deletedAt: null } }),
      this.prisma.deal.count({ where: { organizationId, deletedAt: null } }),
    ]);
    return { ...org, usage: { seatCount, leadCount, dealCount } };
  }

  async updateOrganization(organizationId: string, actorId: string, dto: z.infer<typeof UpdateOrgSchema>) {
    const updated = await this.prisma.organization.update({
      where: { id: organizationId },
      data: dto,
    });
    await this.prisma.auditLog.create({
      data: {
        organizationId,
        actorId,
        action: 'ORG_UPDATED',
        resourceType: 'Organization',
        resourceId: organizationId,
        diffJson: dto,
      },
    });
    return updated;
  }

  async listMembers(organizationId: string) {
    return this.prisma.membership.findMany({
      where: { organizationId },
      include: {
        user: { select: { id: true, email: true, fullName: true, avatarUrl: true, lastLoginAt: true } },
      },
      orderBy: { joinedAt: 'asc' },
    });
  }

  async inviteMember(organizationId: string, actorId: string, dto: z.infer<typeof InviteMemberSchema>) {
    const [subscription, currentSeats] = await Promise.all([
      this.prisma.subscription.findUnique({ where: { organizationId } }),
      this.prisma.membership.count({ where: { organizationId, status: { in: ['ACTIVE', 'INVITED'] } } }),
    ]);

    const seatLimit = subscription?.seatLimit ?? 2;
    if (currentSeats >= seatLimit) {
      throw new AppException(
        'PLAN_SEAT_LIMIT_REACHED',
        `Your plan allows up to ${seatLimit} seats. Upgrade to add more team members.`,
        HttpStatus.PAYMENT_REQUIRED,
        [{ field: 'seatLimit', issue: `${currentSeats} / ${seatLimit}` }],
      );
    }

    let user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (!user) {
      const tempPass = crypto.randomBytes(16).toString('hex');
      user = await this.prisma.user.create({
        data: {
          email: dto.email,
          fullName: dto.fullName ?? dto.email.split('@')[0],
          passwordHash: await bcrypt.hash(tempPass, 10),
        },
      });
    }

    const existingMembership = await this.prisma.membership.findUnique({
      where: { organizationId_userId: { organizationId, userId: user.id } },
    });
    if (existingMembership) {
      throw new AppException('MEMBER_ALREADY_EXISTS', 'User is already a member of this workspace.', HttpStatus.CONFLICT);
    }

    const membership = await this.prisma.membership.create({
      data: {
        organizationId,
        userId: user.id,
        role: dto.role as MembershipRole,
        status: 'ACTIVE',
        invitedById: actorId,
      },
      include: {
        user: { select: { id: true, email: true, fullName: true, avatarUrl: true, lastLoginAt: true } },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        organizationId,
        actorId,
        action: 'MEMBER_INVITED',
        resourceType: 'Membership',
        resourceId: membership.id,
        diffJson: { email: dto.email, role: dto.role },
      },
    });

    return membership;
  }

  async updateMemberRole(
    organizationId: string,
    actorId: string,
    actorRole: MembershipRole,
    memberId: string,
    dto: z.infer<typeof UpdateMemberRoleSchema>,
  ) {
    const target = await this.prisma.membership.findFirst({
      where: { id: memberId, organizationId },
    });
    if (!target) throw new AppException('NOT_FOUND', 'Membership not found.', HttpStatus.NOT_FOUND);

    if (target.role === 'OWNER' && actorRole !== 'OWNER') {
      throw new AppException('INSUFFICIENT_ROLE', 'Only an Owner can modify another Owner.', HttpStatus.FORBIDDEN);
    }

    if (target.role === 'OWNER' && dto.role !== 'OWNER') {
      const ownerCount = await this.prisma.membership.count({
        where: { organizationId, role: 'OWNER', status: 'ACTIVE' },
      });
      if (ownerCount <= 1) {
        throw new AppException('SOLE_OWNER_REQUIRED', 'Workspace must retain at least one active Owner.', HttpStatus.UNPROCESSABLE_ENTITY);
      }
    }

    const updated = await this.prisma.membership.update({
      where: { id: target.id },
      data: {
        role: dto.role as MembershipRole,
        ...(dto.status ? { status: dto.status } : {}),
      },
      include: {
        user: { select: { id: true, email: true, fullName: true, avatarUrl: true, lastLoginAt: true } },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        organizationId,
        actorId,
        action: 'MEMBER_ROLE_UPDATED',
        resourceType: 'Membership',
        resourceId: memberId,
        diffJson: dto,
      },
    });

    return updated;
  }

  async removeMember(organizationId: string, actorId: string, memberId: string) {
    const target = await this.prisma.membership.findFirst({ where: { id: memberId, organizationId } });
    if (!target) throw new AppException('NOT_FOUND', 'Membership not found.', HttpStatus.NOT_FOUND);

    if (target.role === 'OWNER') {
      const ownerCount = await this.prisma.membership.count({
        where: { organizationId, role: 'OWNER', status: 'ACTIVE' },
      });
      if (ownerCount <= 1) {
        throw new AppException('SOLE_OWNER_REQUIRED', 'Cannot remove the sole workspace Owner.', HttpStatus.UNPROCESSABLE_ENTITY);
      }
    }

    await this.prisma.membership.delete({ where: { id: target.id } });
    await this.prisma.auditLog.create({
      data: {
        organizationId,
        actorId,
        action: 'MEMBER_REMOVED',
        resourceType: 'Membership',
        resourceId: memberId,
      },
    });
  }

  async listAuditLogs(organizationId: string, page: number, limit: number) {
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { organizationId },
        include: { actor: { select: { id: true, fullName: true, email: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      this.prisma.auditLog.count({ where: { organizationId } }),
    ]);
    return { items, total };
  }
}
