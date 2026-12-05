import { HttpStatus, PipeTransform } from '@nestjs/common';
import { ZodSchema } from 'zod';
import { AppException } from '../errors/app.exception';

export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(
    private readonly schema: ZodSchema<T>,
    private readonly statusCode: HttpStatus = HttpStatus.UNPROCESSABLE_ENTITY,
  ) {}

  transform(value: unknown): T {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        issue: issue.message,
      }));
      throw new AppException(
        this.statusCode === HttpStatus.BAD_REQUEST ? 'BAD_REQUEST' : 'VALIDATION_ERROR',
        'Request validation failed.',
        this.statusCode,
        details,
      );
    }
    return result.data;
  }
}
