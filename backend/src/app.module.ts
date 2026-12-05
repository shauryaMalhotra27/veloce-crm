import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { JwtAuthGuard, RolesGuard } from './common/guards/auth.guards';
import { IdempotencyInterceptor } from './common/interceptors/idempotency.interceptor';
import { RequestIdInterceptor } from './common/interceptors/request-id.interceptor';
import { loadEnv } from './config/env.schema';
import { DatabaseModule } from './database/database.module';
import { ActivitiesController, ActivitiesService } from './modules/activities/activities.module';
import { AiModule } from './modules/ai/ai.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AuthController } from './modules/auth/auth.controller';
import { AuthService } from './modules/auth/auth.service';
import { BillingModule } from './modules/billing/billing.module';
import { CompaniesController } from './modules/companies/companies.controller';
import { CompaniesService } from './modules/companies/companies.service';
import { ContactsController } from './modules/contacts/contacts.controller';
import { ContactsService } from './modules/contacts/contacts.service';
import { DealsController } from './modules/deals/deals.controller';
import { DealsService } from './modules/deals/deals.service';
import { EmailsModule } from './modules/emails/emails.module';
import { HealthController } from './modules/health/health.controller';
import { ImportsModule } from './modules/imports/imports.module';
import { LeadsController } from './modules/leads/leads.controller';
import { LeadsService } from './modules/leads/leads.service';
import { OrganizationsController } from './modules/organizations/organizations.controller';
import { OrganizationsService } from './modules/organizations/organizations.service';
import { PipelinesController } from './modules/pipelines/pipelines.controller';
import { PipelinesService } from './modules/pipelines/pipelines.service';
import { TasksController } from './modules/tasks/tasks.controller';
import { TasksService } from './modules/tasks/tasks.service';

@Module({
  imports: [
    DatabaseModule,
    JwtModule.registerAsync({
      useFactory: () => {
        const env = loadEnv();
        return {
          secret: env.JWT_ACCESS_SECRET,
          signOptions: { expiresIn: env.JWT_ACCESS_TTL as never },
        };
      },
    }),
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,
        limit: process.env.NODE_ENV === 'test' ? 10000 : 120,
      },
    ]),
    EmailsModule,
    AiModule,
    ImportsModule,
    AnalyticsModule,
    BillingModule,
  ],
  controllers: [
    HealthController,
    AuthController,
    OrganizationsController,
    CompaniesController,
    ContactsController,
    LeadsController,
    PipelinesController,
    DealsController,
    TasksController,
    ActivitiesController,
  ],
  providers: [
    AuthService,
    OrganizationsService,
    CompaniesService,
    ContactsService,
    LeadsService,
    PipelinesService,
    DealsService,
    TasksService,
    ActivitiesService,
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: RequestIdInterceptor },
    { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
