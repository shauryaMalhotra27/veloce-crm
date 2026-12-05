import { HttpStatus, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { loadEnv } from '../../config/env.schema';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../database/prisma.service';
import type { MembershipRole } from '../../generated/prisma/enums';
import type { LoginDto, RegisterDto, SwitchOrgDto } from './auth.schemas';

export const DEFAULT_PIPELINE_STAGES = [
  { name: 'Lead In', slug: 'lead-in', position: 0, winProbability: 10, colorHex: '#64748B', isWonStage: false, isLostStage: false },
  { name: 'Qualified', slug: 'qualified', position: 1, winProbability: 25, colorHex: '#2563EB', isWonStage: false, isLostStage: false },
  { name: 'Discovery', slug: 'discovery', position: 2, winProbability: 40, colorHex: '#0EA5E9', isWonStage: false, isLostStage: false },
  { name: 'Proposal Sent', slug: 'proposal-sent', position: 3, winProbability: 65, colorHex: '#4F46E5', isWonStage: false, isLostStage: false },
  { name: 'Negotiation', slug: 'negotiation', position: 4, winProbability: 85, colorHex: '#D97706', isWonStage: false, isLostStage: false },
  { name: 'Closed Won', slug: 'closed-won', position: 5, winProbability: 100, colorHex: '#059669', isWonStage: true, isLostStage: false },
  { name: 'Closed Lost', slug: 'closed-lost', position: 6, winProbability: 0, colorHex: '#DC2626', isWonStage: false, isLostStage: true },
];

export interface AuthSessionTokens {
  accessToken: string;
  refreshToken: string;
  user: {
    id: string;
    email: string;
    fullName: string;
  };
  organization: {
    id: string;
    name: string;
    slug: string;
    planTier: string;
    role: MembershipRole;
  };
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
  ) {}

  private hashToken(raw: string): string {
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  private slugify(input: string): string {
    const base = input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
    const suffix = crypto.randomBytes(3).toString('hex');
    return `${base || 'workspace'}-${suffix}`;
  }

  private async issueTokens(params: {
    userId: string;
    email: string;
    fullName: string;
    organizationId: string;
    organizationName: string;
    organizationSlug: string;
    planTier: string;
    role: MembershipRole;
    familyId?: string;
    userAgent?: string;
    ipAddress?: string;
  }): Promise<AuthSessionTokens> {
    const env = loadEnv();
    const accessToken = await this.jwtService.signAsync(
      {
        sub: params.userId,
        email: params.email,
        fullName: params.fullName,
        orgId: params.organizationId,
        role: params.role,
      },
      {
        secret: env.JWT_ACCESS_SECRET,
        expiresIn: env.JWT_ACCESS_TTL as never,
      },
    );

    const refreshToken = crypto.randomBytes(48).toString('base64url');
    const tokenHash = this.hashToken(refreshToken);
    const familyId = params.familyId ?? crypto.randomUUID();
    const expiresAt = new Date(Date.now() + env.JWT_REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000);

    await this.prisma.refreshSession.create({
      data: {
        userId: params.userId,
        organizationId: params.organizationId,
        familyId,
        tokenHash,
        userAgent: params.userAgent?.slice(0, 255),
        ipAddress: params.ipAddress?.slice(0, 45),
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: params.userId,
        email: params.email,
        fullName: params.fullName,
      },
      organization: {
        id: params.organizationId,
        name: params.organizationName,
        slug: params.organizationSlug,
        planTier: params.planTier,
        role: params.role,
      },
    };
  }

  async register(dto: RegisterDto, meta: { userAgent?: string; ipAddress?: string }): Promise<AuthSessionTokens> {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) {
      throw new AppException('EMAIL_ALREADY_EXISTS', 'An account with this email already exists.', HttpStatus.CONFLICT, [
        { field: 'email', issue: 'Already registered' },
      ]);
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const slug = this.slugify(dto.organizationName);
    const now = new Date();
    const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const created = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: dto.email,
          passwordHash,
          fullName: dto.fullName,
          lastLoginAt: now,
        },
      });

      const organization = await tx.organization.create({
        data: {
          name: dto.organizationName,
          slug,
          billingEmail: dto.email,
          planTier: 'FREE',
          aiMonthlyTokenLimit: 50000,
        },
      });

      const membership = await tx.membership.create({
        data: {
          organizationId: organization.id,
          userId: user.id,
          role: 'OWNER',
          status: 'ACTIVE',
        },
      });

      await tx.subscription.create({
        data: {
          organizationId: organization.id,
          planTier: 'FREE',
          status: 'ACTIVE',
          seatLimit: 2,
          leadLimit: 500,
          aiTokenMonthlyLimit: 50000,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
        },
      });

      const pipeline = await tx.pipeline.create({
        data: {
          organizationId: organization.id,
          name: 'Default B2B Sales',
          isDefault: true,
        },
      });

      for (const stage of DEFAULT_PIPELINE_STAGES) {
        await tx.pipelineStage.create({
          data: {
            organizationId: organization.id,
            pipelineId: pipeline.id,
            ...stage,
          },
        });
      }

      return { user, organization, membership };
    });

    return this.issueTokens({
      userId: created.user.id,
      email: created.user.email,
      fullName: created.user.fullName,
      organizationId: created.organization.id,
      organizationName: created.organization.name,
      organizationSlug: created.organization.slug,
      planTier: created.organization.planTier,
      role: created.membership.role,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
    });
  }

  async login(dto: LoginDto, meta: { userAgent?: string; ipAddress?: string }): Promise<AuthSessionTokens> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: {
        memberships: {
          where: { status: 'ACTIVE' },
          include: { organization: true },
          orderBy: { joinedAt: 'asc' },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new AppException('AUTH_INVALID_CREDENTIALS', 'Invalid email or password.', HttpStatus.UNAUTHORIZED);
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) {
      throw new AppException('AUTH_INVALID_CREDENTIALS', 'Invalid email or password.', HttpStatus.UNAUTHORIZED);
    }

    const activeMembership = user.memberships[0];
    if (!activeMembership) {
      throw new AppException('NO_ACTIVE_WORKSPACE', 'No active workspace membership found.', HttpStatus.FORBIDDEN);
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return this.issueTokens({
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      organizationId: activeMembership.organization.id,
      organizationName: activeMembership.organization.name,
      organizationSlug: activeMembership.organization.slug,
      planTier: activeMembership.organization.planTier,
      role: activeMembership.role,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
    });
  }

  async refresh(rawRefreshToken: string, meta: { userAgent?: string; ipAddress?: string }): Promise<AuthSessionTokens> {
    if (!rawRefreshToken) {
      throw new AppException('REFRESH_TOKEN_MISSING', 'Refresh token cookie is required.', HttpStatus.UNAUTHORIZED);
    }

    const tokenHash = this.hashToken(rawRefreshToken);
    const session = await this.prisma.refreshSession.findUnique({
      where: { tokenHash },
      include: {
        user: true,
        organization: true,
      },
    });

    if (!session) {
      throw new AppException('REFRESH_TOKEN_INVALID', 'Refresh session is invalid.', HttpStatus.UNAUTHORIZED);
    }

    // Reuse detection: if token was already rotated/revoked, invalidate entire family
    if (session.revokedAt) {
      await this.prisma.refreshSession.updateMany({
        where: { familyId: session.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new AppException(
        'REFRESH_TOKEN_REUSED',
        'Refresh token reuse detected. All sessions in this family were revoked.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (session.expiresAt < new Date() || !session.user.isActive) {
      throw new AppException('REFRESH_TOKEN_EXPIRED', 'Refresh session has expired.', HttpStatus.UNAUTHORIZED);
    }

    const membership = await this.prisma.membership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: session.organizationId,
          userId: session.userId,
        },
      },
    });

    if (!membership || membership.status !== 'ACTIVE') {
      throw new AppException('WORKSPACE_ACCESS_REVOKED', 'Membership is no longer active.', HttpStatus.UNAUTHORIZED);
    }

    await this.prisma.refreshSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    return this.issueTokens({
      userId: session.user.id,
      email: session.user.email,
      fullName: session.user.fullName,
      organizationId: session.organization.id,
      organizationName: session.organization.name,
      organizationSlug: session.organization.slug,
      planTier: session.organization.planTier,
      role: membership.role,
      familyId: session.familyId,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
    });
  }

  async logout(rawRefreshToken: string | undefined): Promise<void> {
    if (!rawRefreshToken) return;
    const tokenHash = this.hashToken(rawRefreshToken);
    const session = await this.prisma.refreshSession.findUnique({ where: { tokenHash } });
    if (session) {
      await this.prisma.refreshSession.updateMany({
        where: { familyId: session.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
  }

  async switchOrg(userId: string, dto: SwitchOrgDto, meta: { userAgent?: string; ipAddress?: string }): Promise<AuthSessionTokens> {
    const membership = await this.prisma.membership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: dto.organizationId,
          userId,
        },
      },
      include: {
        user: true,
        organization: true,
      },
    });

    if (!membership || membership.status !== 'ACTIVE') {
      throw new AppException('NOT_FOUND', 'Workspace membership not found.', HttpStatus.NOT_FOUND);
    }

    return this.issueTokens({
      userId: membership.user.id,
      email: membership.user.email,
      fullName: membership.user.fullName,
      organizationId: membership.organization.id,
      organizationName: membership.organization.name,
      organizationSlug: membership.organization.slug,
      planTier: membership.organization.planTier,
      role: membership.role,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
    });
  }

  async getMe(userId: string, activeOrganizationId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        avatarUrl: true,
        lastLoginAt: true,
        memberships: {
          where: { status: 'ACTIVE' },
          include: {
            organization: {
              include: { subscription: true },
            },
          },
        },
      },
    });

    if (!user) {
      throw new AppException('UNAUTHORIZED', 'User not found.', HttpStatus.UNAUTHORIZED);
    }

    const activeMembership = user.memberships.find((m) => m.organizationId === activeOrganizationId);
    if (!activeMembership) {
      throw new AppException('UNAUTHORIZED', 'Active workspace not accessible.', HttpStatus.UNAUTHORIZED);
    }

    const [seatCount, leadCount] = await Promise.all([
      this.prisma.membership.count({ where: { organizationId: activeOrganizationId, status: { in: ['ACTIVE', 'INVITED'] } } }),
      this.prisma.lead.count({ where: { organizationId: activeOrganizationId, deletedAt: null } }),
    ]);

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        avatarUrl: user.avatarUrl,
        lastLoginAt: user.lastLoginAt,
      },
      activeOrganization: {
        id: activeMembership.organization.id,
        name: activeMembership.organization.name,
        slug: activeMembership.organization.slug,
        planTier: activeMembership.organization.planTier,
        defaultCurrency: activeMembership.organization.defaultCurrency,
        timezone: activeMembership.organization.timezone,
        role: activeMembership.role,
        aiMonthlyTokenLimit: activeMembership.organization.aiMonthlyTokenLimit,
        aiTokensUsedThisPeriod: activeMembership.organization.aiTokensUsedThisPeriod,
        seatCount,
        leadCount,
        subscription: activeMembership.organization.subscription,
      },
      workspaces: user.memberships.map((m) => ({
        organizationId: m.organizationId,
        name: m.organization.name,
        slug: m.organization.slug,
        planTier: m.organization.planTier,
        role: m.role,
      })),
    };
  }

  async requestPasswordReset(email: string): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) return; // non-enumerating
    const rawToken = crypto.randomBytes(32).toString('hex');
    await this.prisma.user.update({
      where: { id: user.id },
      data: {
        passwordResetTokenHash: this.hashToken(rawToken),
        passwordResetExpiresAt: new Date(Date.now() + 30 * 60 * 1000),
      },
    });
  }
}
