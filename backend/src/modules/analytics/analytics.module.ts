import { Controller, Get, Injectable, Module, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthContext, CurrentUser, RequestId } from '../../common/decorators/auth.decorators';
import { buildEnvelope } from '../../common/utils/response.util';
import { PrismaService } from '../../database/prisma.service';
import { CacheService } from '../../infrastructure/cache/cache.port';
import { computeWeightedAmountCents } from '../deals/deals.service';

@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async getOverview(organizationId: string, range: string) {
    const cacheKey = `analytics:${organizationId}:${range}`;
    const cached = await this.cache.get<Record<string, unknown>>(cacheKey);
    if (cached) return cached;

    const days = range === '7d' ? 7 : range === '90d' ? 90 : range === '12m' ? 365 : 30;
    const now = new Date();
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const rangeStart = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

    const [deals, stages, leads, tasks, activities, members, aiLogs] = await Promise.all([
      this.prisma.deal.findMany({
        where: { organizationId, deletedAt: null },
        include: { stage: true, owner: { select: { id: true, fullName: true } } },
      }),
      this.prisma.pipelineStage.findMany({
        where: { organizationId },
        orderBy: { position: 'asc' },
      }),
      this.prisma.lead.findMany({
        where: { organizationId, deletedAt: null },
        select: { id: true, source: true, status: true, aiScore: true, aiScoreTier: true, estimatedValueCents: true, createdAt: true },
      }),
      this.prisma.task.findMany({
        where: { organizationId },
        select: { id: true, status: true, dueAt: true },
      }),
      this.prisma.activity.findMany({
        where: { organizationId, occurredAt: { gte: rangeStart } },
        select: { actorId: true },
      }),
      this.prisma.membership.findMany({
        where: { organizationId, status: 'ACTIVE' },
        include: { user: { select: { id: true, fullName: true } } },
      }),
      this.prisma.aiExecutionLog.findMany({
        where: { organizationId, createdAt: { gte: rangeStart } },
        select: { totalTokens: true, estimatedCostUsdMicros: true, feature: true },
      }),
    ]);

    const openDeals = deals.filter((d) => d.status === 'OPEN');
    const wonDeals = deals.filter((d) => d.status === 'WON');
    const closedDeals = deals.filter((d) => d.status === 'WON' || d.status === 'LOST');

    const openPipelineCents = openDeals.reduce((sum, d) => sum + d.amountCents, 0);
    const weightedForecastCents = openDeals.reduce(
      (sum, d) => sum + computeWeightedAmountCents(d.amountCents, d.probability),
      0,
    );
    const wonThisMonthCents = wonDeals
      .filter((d) => d.actualCloseDate && d.actualCloseDate >= startOfMonth)
      .reduce((sum, d) => sum + d.amountCents, 0);
    const totalWonCents = wonDeals.reduce((sum, d) => sum + d.amountCents, 0);
    const overdueTasksCount = tasks.filter(
      (t) => t.dueAt < now && (t.status === 'TODO' || t.status === 'IN_PROGRESS'),
    ).length;
    const winRatePct = closedDeals.length > 0 ? Math.round((wonDeals.length / closedDeals.length) * 1000) / 10 : 0;

    // Monthly won vs weighted pipeline (last 6 months)
    const monthlyRevenue: Array<{ month: string; wonDollars: number; pipelineDollars: number }> = [];
    for (let m = 5; m >= 0; m--) {
      const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 1));
      const nextDt = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 1));
      const label = dt.toLocaleString('en-US', { month: 'short', year: '2-digit', timeZone: 'UTC' });

      const wonInMonth = wonDeals
        .filter((d) => d.actualCloseDate && d.actualCloseDate >= dt && d.actualCloseDate < nextDt)
        .reduce((s, d) => s + d.amountCents, 0);

      const pipelineInMonth = openDeals
        .filter((d) => {
          const ref = d.expectedCloseDate ?? d.createdAt;
          return ref >= dt && ref < nextDt;
        })
        .reduce((s, d) => s + computeWeightedAmountCents(d.amountCents, d.probability), 0);

      monthlyRevenue.push({
        month: label,
        wonDollars: Math.round(wonInMonth / 100),
        pipelineDollars: Math.round(pipelineInMonth / 100),
      });
    }

    const stageFunnel = stages.map((stage) => {
      const stageDeals = deals.filter((d) => d.stageId === stage.id);
      return {
        stageId: stage.id,
        stageName: stage.name,
        colorHex: stage.colorHex,
        dealCount: stageDeals.length,
        totalDollars: Math.round(stageDeals.reduce((s, d) => s + d.amountCents, 0) / 100),
        weightedDollars: Math.round(
          stageDeals.reduce((s, d) => s + computeWeightedAmountCents(d.amountCents, d.probability), 0) / 100,
        ),
      };
    });

    const sourceMap: Record<string, { source: string; count: number; hotCount: number; estimatedDollars: number }> = {};
    for (const l of leads) {
      if (!sourceMap[l.source]) {
        sourceMap[l.source] = { source: l.source, count: 0, hotCount: 0, estimatedDollars: 0 };
      }
      sourceMap[l.source].count += 1;
      if (l.aiScoreTier === 'HOT') sourceMap[l.source].hotCount += 1;
      sourceMap[l.source].estimatedDollars += Math.round(l.estimatedValueCents / 100);
    }

    const repLeaderboard = members
      .map((m) => {
        const repDeals = deals.filter((d) => d.ownerId === m.user.id);
        const repWon = repDeals.filter((d) => d.status === 'WON');
        const repOpen = repDeals.filter((d) => d.status === 'OPEN');
        const repActs = activities.filter((a) => a.actorId === m.user.id);
        return {
          userId: m.user.id,
          fullName: m.user.fullName,
          role: m.role,
          wonDeals: repWon.length,
          wonCents: repWon.reduce((s, d) => s + d.amountCents, 0),
          openPipelineCents: repOpen.reduce((s, d) => s + d.amountCents, 0),
          activitiesLogged: repActs.length,
        };
      })
      .sort((a, b) => b.wonCents - a.wonCents || b.openPipelineCents - a.openPipelineCents);

    const payload = {
      range,
      kpis: {
        openPipelineCents,
        weightedForecastCents,
        wonThisMonthCents,
        totalWonCents,
        overdueTasksCount,
        winRatePct,
        totalLeads: leads.length,
        hotLeadsCount: leads.filter((l) => l.aiScoreTier === 'HOT').length,
        openDealsCount: openDeals.length,
      },
      monthlyRevenue,
      stageFunnel,
      sourceBreakdown: Object.values(sourceMap),
      repLeaderboard,
      aiSummary: {
        callsInRange: aiLogs.length,
        tokensInRange: aiLogs.reduce((s, l) => s + l.totalTokens, 0),
        costUsdInRange: Math.round((aiLogs.reduce((s, l) => s + l.estimatedCostUsdMicros, 0) / 1_000_000) * 10000) / 10000,
      },
    };

    await this.cache.set(cacheKey, payload, 30);
    return payload;
  }
}

@ApiTags('Analytics')
@ApiBearerAuth()
@Controller('analytics')
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('overview')
  async overview(
    @CurrentUser() auth: AuthContext,
    @Query('range') range = '30d',
    @RequestId() requestId: string,
  ) {
    const data = await this.analyticsService.getOverview(auth.organizationId, range);
    return buildEnvelope(data, requestId);
  }
}

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
