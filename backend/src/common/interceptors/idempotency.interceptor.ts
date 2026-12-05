import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Request, Response } from 'express';
import { Observable, from, of, switchMap, tap } from 'rxjs';
import { PrismaService } from '../../database/prisma.service';
import type { AuthContext } from '../decorators/auth.decorators';

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly prisma: PrismaService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { auth?: AuthContext }>();
    const res = http.getResponse<Response>();

    const keyHeader = req.headers['idempotency-key'];
    const key = typeof keyHeader === 'string' ? keyHeader.trim() : '';
    if (!key || !req.auth?.organizationId || req.method === 'GET') {
      return next.handle();
    }

    const organizationId = req.auth.organizationId;
    const method = req.method;
    const path = req.path;

    return from(
      this.prisma.idempotencyRecord.findUnique({
        where: {
          organizationId_key_method_path: { organizationId, key, method, path },
        },
      }),
    ).pipe(
      switchMap((existing) => {
        if (existing && existing.expiresAt > new Date()) {
          res.status(existing.statusCode);
          return of(existing.responseBody);
        }
        return next.handle().pipe(
          tap((body) => {
            const statusCode = res.statusCode || 200;
            if (statusCode >= 200 && statusCode < 300) {
              void this.prisma.idempotencyRecord
                .upsert({
                  where: {
                    organizationId_key_method_path: { organizationId, key, method, path },
                  },
                  create: {
                    organizationId,
                    key,
                    method,
                    path,
                    statusCode,
                    responseBody: body as object,
                    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
                  },
                  update: {
                    statusCode,
                    responseBody: body as object,
                    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
                  },
                })
                .catch(() => undefined);
            }
          }),
        );
      }),
    );
  }
}
