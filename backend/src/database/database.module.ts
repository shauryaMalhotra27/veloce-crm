import { Global, Module } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { CacheService } from '../infrastructure/cache/cache.port';
import { QueueService } from '../infrastructure/queue/queue.port';
import { StorageService } from '../infrastructure/storage/storage.port';
import { MailerService } from '../infrastructure/mailer/mailer.port';

@Global()
@Module({
  providers: [PrismaService, CacheService, QueueService, StorageService, MailerService],
  exports: [PrismaService, CacheService, QueueService, StorageService, MailerService],
})
export class DatabaseModule {}
