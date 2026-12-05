import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Injectable, Module, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import Stripe from 'stripe';
import { z } from 'zod';
import { AuthContext, CurrentUser, Public, RequestId, Roles } from '../../common/decorators/auth.decorators';
import { AppException } from '../../common/errors/app.exception';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { buildEnvelope } from '../../common/utils/response.util';
import { loadEnv } from '../../config/env.schema';
import { PrismaService } from '../../database/prisma.service';
import type { PlanTier } from '../../generated/prisma/enums';

export const PLAN_CATALOG = {
  FREE: {
    tier: 'FREE' as PlanTier,
    name: 'Free Starter',
    monthlyPriceCents: 0,
    seatLimit: 2,
    leadLimit: 500,
    aiTokenMonthlyLimit: 50000,
    features: ['Up to 2 team seats', '500 active leads', '50,000 monthly AI tokens', 'Kanban pipeline & tasks'],
  },
  PRO: {
    tier: 'PRO' as PlanTier,
    name: 'Pro Revenue',
    monthlyPriceCents: 2900,
    seatLimit: 10,
    leadLimit: 10000,
    aiTokenMonthlyLimit: 1000000,
    features: ['Up to 10 team seats', '10,000 active leads', '1,000,000 monthly AI tokens', 'CSV import/export & AI Copilot'],
  },
  TEAM: {
    tier: 'TEAM' as PlanTier,
    name: 'Team Scale',
    monthlyPriceCents: 7900,
    seatLimit: 50,
    leadLimit: 100000,
    aiTokenMonthlyLimit: 5000000,
    features: ['Up to 50 team seats', '100,000 active leads', '5,000,000 monthly AI tokens', 'Priority audit logs & multi-pipeline'],
  },
};

export const CheckoutSchema = z.object({
  targetPlan: z.enum(['FREE', 'PRO', 'TEAM']),
});

@Injectable()
export class BillingService {
  private readonly stripe: Stripe | null;
  private readonly webhookSecret: string;

  constructor(private readonly prisma: PrismaService) {
    const env = loadEnv();
    this.stripe = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY) : null;
    this.webhookSecret = env.STRIPE_WEBHOOK_SECRET;
  }

  async getSubscriptionOverview(organizationId: string) {
    const [org, subscription, invoices, seatCount, leadCount] = await Promise.all([
      this.prisma.organization.findUnique({ where: { id: organizationId } }),
      this.prisma.subscription.findUnique({ where: { organizationId } }),
      this.prisma.billingInvoice.findMany({
        where: { organizationId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.prisma.membership.count({ where: { organizationId, status: { in: ['ACTIVE', 'INVITED'] } } }),
      this.prisma.lead.count({ where: { organizationId, deletedAt: null } }),
    ]);

    if (!org) throw new AppException('NOT_FOUND', 'Organization not found.', HttpStatus.NOT_FOUND);

    return {
      planTier: org.planTier,
      subscription,
      usage: {
        seatCount,
        seatLimit: subscription?.seatLimit ?? PLAN_CATALOG[org.planTier].seatLimit,
        leadCount,
        leadLimit: subscription?.leadLimit ?? PLAN_CATALOG[org.planTier].leadLimit,
        aiTokensUsedThisPeriod: org.aiTokensUsedThisPeriod,
        aiTokenMonthlyLimit: org.aiMonthlyTokenLimit,
      },
      catalog: Object.values(PLAN_CATALOG),
      invoices,
      providerMode: this.stripe ? 'LIVE_STRIPE' : 'SANDBOX',
    };
  }

  async applyPlanChange(organizationId: string, targetPlan: PlanTier, stripeSubId?: string) {
    const plan = PLAN_CATALOG[targetPlan];
    const now = new Date();
    const periodEnd = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    return this.prisma.$transaction(async (tx) => {
      await tx.organization.update({
        where: { id: organizationId },
        data: {
          planTier: targetPlan,
          aiMonthlyTokenLimit: plan.aiTokenMonthlyLimit,
        },
      });

      const subscription = await tx.subscription.upsert({
        where: { organizationId },
        create: {
          organizationId,
          planTier: targetPlan,
          status: 'ACTIVE',
          stripeSubscriptionId: stripeSubId,
          seatLimit: plan.seatLimit,
          leadLimit: plan.leadLimit,
          aiTokenMonthlyLimit: plan.aiTokenMonthlyLimit,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
        },
        update: {
          planTier: targetPlan,
          status: 'ACTIVE',
          ...(stripeSubId ? { stripeSubscriptionId: stripeSubId } : {}),
          seatLimit: plan.seatLimit,
          leadLimit: plan.leadLimit,
          aiTokenMonthlyLimit: plan.aiTokenMonthlyLimit,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
        },
      });

      let invoice = null;
      if (plan.monthlyPriceCents > 0) {
        invoice = await tx.billingInvoice.create({
          data: {
            organizationId,
            subscriptionId: subscription.id,
            amountCents: plan.monthlyPriceCents,
            currency: 'USD',
            status: 'PAID',
            periodStart: now,
            periodEnd,
            paidAt: now,
          },
        });
      }

      return { subscription, invoice };
    });
  }

  async createCheckout(organizationId: string, actorId: string, targetPlan: PlanTier) {
    const env = loadEnv();
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId } });
    if (!org) throw new AppException('NOT_FOUND', 'Organization not found.', HttpStatus.NOT_FOUND);

    const priceId = targetPlan === 'PRO' ? env.STRIPE_PRICE_PRO : targetPlan === 'TEAM' ? env.STRIPE_PRICE_TEAM : '';
    if (this.stripe && priceId) {
      const session = await this.stripe.checkout.sessions.create({
        mode: 'subscription',
        customer_email: org.billingEmail,
        line_items: [{ price: priceId, quantity: 1 }],
        success_url: `${env.FRONTEND_URL}/settings/billing?checkout=success`,
        cancel_url: `${env.FRONTEND_URL}/settings/billing?checkout=cancelled`,
        metadata: { organizationId, targetPlan },
      });
      return {
        providerMode: 'LIVE_STRIPE',
        checkoutUrl: session.url,
        sessionId: session.id,
      };
    }

    const result = await this.applyPlanChange(organizationId, targetPlan);
    await this.prisma.auditLog.create({
      data: {
        organizationId,
        actorId,
        action: 'PLAN_UPGRADED_SANDBOX',
        resourceType: 'Subscription',
        resourceId: result.subscription.id,
        diffJson: { targetPlan },
      },
    });

    return {
      providerMode: 'SANDBOX',
      checkoutUrl: null,
      subscription: result.subscription,
      invoice: result.invoice,
    };
  }

  async handleWebhook(rawBody: Buffer, signature?: string) {
    if (!this.stripe || !this.webhookSecret) {
      return { received: true, mode: 'sandbox_ignored' };
    }
    if (!signature) {
      throw new AppException('INVALID_WEBHOOK_SIGNATURE', 'Missing Stripe signature header.', HttpStatus.BAD_REQUEST);
    }
    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(rawBody, signature, this.webhookSecret);
    } catch {
      throw new AppException('INVALID_WEBHOOK_SIGNATURE', 'Stripe webhook verification failed.', HttpStatus.BAD_REQUEST);
    }

    if (event.type === 'checkout.session.completed') {
      const session = event.data.object as Stripe.Checkout.Session;
      const orgId = session.metadata?.organizationId;
      const targetPlan = (session.metadata?.targetPlan as PlanTier | undefined) ?? 'PRO';
      if (orgId) {
        await this.applyPlanChange(orgId, targetPlan, typeof session.subscription === 'string' ? session.subscription : undefined);
      }
    }
    return { received: true };
  }
}

@ApiTags('Billing')
@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @ApiBearerAuth()
  @Roles('OWNER', 'ADMIN')
  @Get('subscription')
  async getSubscription(@CurrentUser() auth: AuthContext, @RequestId() requestId: string) {
    const data = await this.billingService.getSubscriptionOverview(auth.organizationId);
    return buildEnvelope(data, requestId);
  }

  @ApiBearerAuth()
  @Roles('OWNER', 'ADMIN')
  @Post('checkout')
  async checkout(
    @CurrentUser() auth: AuthContext,
    @Body(new ZodValidationPipe(CheckoutSchema)) dto: ReturnType<typeof CheckoutSchema.parse>,
    @RequestId() requestId: string,
  ) {
    const result = await this.billingService.createCheckout(auth.organizationId, auth.userId, dto.targetPlan as PlanTier);
    return buildEnvelope(result, requestId);
  }

  @Public()
  @HttpCode(HttpStatus.OK)
  @Post('webhook')
  async webhook(@Req() req: Request & { rawBody?: Buffer }, @Headers('stripe-signature') signature?: string) {
    const raw = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
    return this.billingService.handleWebhook(raw, signature);
  }
}

@Module({
  controllers: [BillingController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}
