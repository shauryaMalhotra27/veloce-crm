import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { IS_PUBLIC_KEY, ROLES_KEY, AuthContext } from '../decorators/auth.decorators';
import { AppException } from '../errors/app.exception';
import { loadEnv } from '../../config/env.schema';
import { PrismaService } from '../../database/prisma.service';
import type { MembershipRole } from '../../generated/prisma/enums';

export interface JwtPayload {
  sub: string;
  email: string;
  fullName: string;
  orgId: string;
  role: MembershipRole;
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwtService: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<Request & { auth?: AuthContext }>();
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw new AppException('UNAUTHORIZED', 'Missing or invalid authorization token.', HttpStatus.UNAUTHORIZED);
    }

    const token = header.slice('Bearer '.length).trim();
    const env = loadEnv();
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(token, { secret: env.JWT_ACCESS_SECRET });
    } catch {
      throw new AppException('UNAUTHORIZED', 'Access token is invalid or expired.', HttpStatus.UNAUTHORIZED);
    }

    const membership = await this.prisma.membership.findUnique({
      where: {
        organizationId_userId: {
          organizationId: payload.orgId,
          userId: payload.sub,
        },
      },
      include: {
        user: { select: { isActive: true, email: true, fullName: true } },
      },
    });

    if (!membership || membership.status !== 'ACTIVE' || !membership.user.isActive) {
      throw new AppException('UNAUTHORIZED', 'Workspace membership is no longer active.', HttpStatus.UNAUTHORIZED);
    }

    req.auth = {
      userId: payload.sub,
      email: membership.user.email,
      fullName: membership.user.fullName,
      organizationId: payload.orgId,
      role: membership.role,
    };
    return true;
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const requiredRoles = this.reflector.getAllAndOverride<MembershipRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) return true;

    const req = context.switchToHttp().getRequest<{ auth?: AuthContext }>();
    if (!req.auth || !requiredRoles.includes(req.auth.role)) {
      throw new AppException(
        'INSUFFICIENT_ROLE',
        'Your workspace role does not permit this action.',
        HttpStatus.FORBIDDEN,
      );
    }
    return true;
  }
}
