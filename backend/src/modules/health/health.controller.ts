import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public, RequestId } from '../../common/decorators/auth.decorators';
import { buildEnvelope } from '../../common/utils/response.util';
import { loadEnv } from '../../config/env.schema';
import { PrismaService } from '../../database/prisma.service';
import { CacheService } from '../../infrastructure/cache/cache.port';
import { QueueService } from '../../infrastructure/queue/queue.port';

@ApiTags('System')
@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly queue: QueueService,
  ) {}

  @Public()
  @Get()
  async check(@RequestId() requestId: string) {
    await this.prisma.$queryRaw`SELECT 1`;
    const env = loadEnv();
    return buildEnvelope(
      {
        status: 'ok',
        service: 'velocecrm-api',
        database: this.prisma.dbEngine,
        cache: this.cache.getMode(),
        queue: this.queue.getMode(),
        aiProvider: env.GEMINI_API_KEY ? 'live_gemini' : 'sandbox',
        timestamp: new Date().toISOString(),
      },
      requestId,
    );
  }
}
