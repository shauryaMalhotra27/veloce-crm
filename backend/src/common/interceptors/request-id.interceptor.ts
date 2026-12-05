import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import crypto from 'node:crypto';
import { Observable, tap } from 'rxjs';
import { Request, Response } from 'express';
import { logger } from '../logger';

@Injectable()
export class RequestIdInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const req = http.getRequest<Request & { requestId?: string; auth?: { userId: string; organizationId: string } }>();
    const res = http.getResponse<Response>();

    const incomingId = req.headers['x-request-id'];
    const requestId =
      typeof incomingId === 'string' && incomingId.trim().length > 0
        ? incomingId.trim().slice(0, 64)
        : `req_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;

    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);
    const start = Date.now();

    return next.handle().pipe(
      tap(() => {
        logger.info({
          requestId,
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          latencyMs: Date.now() - start,
          organizationId: req.auth?.organizationId,
          userId: req.auth?.userId,
        });
      }),
    );
  }
}
