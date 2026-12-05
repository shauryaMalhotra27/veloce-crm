import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { logger } from './common/logger';
import { loadEnv } from './config/env.schema';
import { runPgliteMigrations } from '../prisma/migrate-pglite';

async function bootstrap() {
  const env = loadEnv();
  if (env.DATABASE_URL.startsWith('pglite://') && env.DATABASE_URL !== 'pglite://memory') {
    await runPgliteMigrations(env.DATABASE_URL);
  }

  const app = await NestFactory.create(AppModule, {
    rawBody: true,
    logger: ['error', 'warn'],
  });

  app.setGlobalPrefix('api/v1');
  app.enableShutdownHooks();

  app.use(helmet());
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.enableCors({
    origin: [env.FRONTEND_URL, 'http://127.0.0.1:3000'],
    credentials: true,
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('VeloceCRM API')
    .setDescription('AI-Powered Multi-Tenant CRM & Sales Management Platform API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(env.PORT);
  logger.info(`VeloceCRM API listening on http://localhost:${env.PORT}/api/v1`);
}

void bootstrap();
