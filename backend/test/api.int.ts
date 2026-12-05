import fs from 'node:fs';
import path from 'node:path';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { resetEnvCache } from '../src/config/env.schema';
import { PrismaService } from '../src/database/prisma.service';
import { QueueService } from '../src/infrastructure/queue/queue.port';

describe('VeloceCRM API Integration Suite (Embedded PGlite)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let queue: QueueService;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'pglite://memory';
    process.env.REDIS_URL = '';
    process.env.GEMINI_API_KEY = '';
    resetEnvCache();

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());

    prisma = app.get(PrismaService);
    queue = app.get(QueueService);

    await prisma.onModuleInit();
    const migrationsDir = path.resolve(process.cwd(), 'prisma/migrations');
    const dirs = fs.readdirSync(migrationsDir).sort();
    for (const dir of dirs) {
      const sqlFile = path.join(migrationsDir, dir, 'migration.sql');
      if (fs.existsSync(sqlFile)) {
        const sql = fs.readFileSync(sqlFile, 'utf8').replace(/^\uFEFF/, '');
        await prisma.execRawSql(sql);
      }
    }

    await app.init();
  }, 30000);

  afterAll(async () => {
    await queue.drainInProcess();
    await app.close();
  });

  it('verifies health check, multi-tenant registration, IDOR isolation, RBAC, and refresh token replay', async () => {
    const server = app.getHttpServer();

    const healthRes = await request(server).get('/api/v1/health').expect(200);
    expect(healthRes.body.data.status).toBe('ok');
    expect(healthRes.body.data.database).toBe('pglite');

    // Register Tenant A
    const regA = await request(server)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Alice Owner',
        email: 'alice@tenanta.io',
        password: 'Password123!',
        organizationName: 'Tenant A Corp',
      })
      .expect(201);

    const tokenA = regA.body.data.accessToken as string;
    const cookiesA = regA.headers['set-cookie'] as unknown as string[];
    expect(tokenA).toBeTruthy();
    expect(cookiesA.some((c) => c.startsWith('veloce_refresh='))).toBe(true);

    // Register Tenant B
    const regB = await request(server)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Bob Owner',
        email: 'bob@tenantb.io',
        password: 'Password123!',
        organizationName: 'Tenant B Corp',
      })
      .expect(201);
    const tokenB = regB.body.data.accessToken as string;

    // Tenant A creates a Lead
    const leadRes = await request(server)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        firstName: 'Siddharth',
        lastName: 'Patel',
        email: 's.patel@kestrel.io',
        jobTitle: 'VP of Operations',
        companyNameRaw: 'Kestrel Logistics',
        estimatedValueCents: 4800000,
        source: 'WEB_FORM',
      })
      .expect(201);

    const leadId = leadRes.body.data.id as string;

    // SEC-01: Tenant B must get 404 (not 200 or 403) when accessing Tenant A's lead
    await request(server)
      .get(`/api/v1/leads/${leadId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    // SEC-02: Invite VIEWER to Tenant A and assert 403 on write endpoints
    await request(server)
      .post('/api/v1/org/members/invite')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ email: 'viewer@tenanta.io', fullName: 'Vic Viewer', role: 'VIEWER' })
      .expect(201);

    // Update viewer password directly to test login
    const viewerUser = await prisma.user.findUniqueOrThrow({ where: { email: 'viewer@tenanta.io' } });
    const bcrypt = await import('bcryptjs');
    await prisma.user.update({
      where: { id: viewerUser.id },
      data: { passwordHash: await bcrypt.hash('Password123!', 10) },
    });
    const viewerLogin = await request(server)
      .post('/api/v1/auth/login')
      .send({ email: 'viewer@tenanta.io', password: 'Password123!' })
      .expect(200);
    const viewerToken = viewerLogin.body.data.accessToken as string;

    const viewerWrite = await request(server)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        firstName: 'Blocked',
        lastName: 'Lead',
        email: 'blocked@test.io',
      })
      .expect(403);
    expect(viewerWrite.body.error.code).toBe('INSUFFICIENT_ROLE');

    // SEC-03: Refresh token rotation and replay detection
    const refresh1 = await request(server)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookiesA)
      .expect(200);
    const rotatedCookies = refresh1.headers['set-cookie'] as unknown as string[];
    expect(rotatedCookies).toBeTruthy();

    // Replaying old cookie must fail with REFRESH_TOKEN_REUSED and revoke family
    const replayRes = await request(server)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookiesA)
      .expect(401);
    expect(replayRes.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    // Even the rotated token from that compromised family is now revoked
    await request(server)
      .post('/api/v1/auth/refresh')
      .set('Cookie', rotatedCookies)
      .expect(401);
  });

  it('executes Lead AI scoring, atomic conversion, Kanban stage validation, human-approved email, quota & billing upgrade, and CSV import/export', async () => {
    const server = app.getHttpServer();

    const reg = await request(server)
      .post('/api/v1/auth/register')
      .send({
        fullName: 'Maya Founder',
        email: 'maya@veloceflow.io',
        password: 'Password123!',
        organizationName: 'VeloceFlow Labs',
      })
      .expect(201);

    const token = reg.body.data.accessToken as string;
    const orgId = reg.body.data.organization.id as string;

    // 1. Create Lead & Score with AI Sandbox
    const leadRes = await request(server)
      .post('/api/v1/leads')
      .set('Authorization', `Bearer ${token}`)
      .send({
        firstName: 'Claire',
        lastName: 'Vance',
        email: 'claire@aurelia.io',
        jobTitle: 'Head of Revenue Ops',
        companyNameRaw: 'Aurelia FinTech',
        estimatedValueCents: 5200000,
        source: 'REFERRAL',
      })
      .expect(201);
    const leadId = leadRes.body.data.id as string;

    const scoreRes = await request(server)
      .post(`/api/v1/ai/leads/${leadId}/score`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(scoreRes.body.data.aiScore).toBeGreaterThanOrEqual(75);
    expect(scoreRes.body.data.aiScoreTier).toBe('HOT');
    expect(scoreRes.body.data.telemetry.providerMode).toBe('SANDBOX');

    // 2. Atomic Lead Conversion -> Company + Contact + Deal
    const convertRes = await request(server)
      .post(`/api/v1/leads/${leadId}/convert`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        createDeal: true,
        dealTitle: 'Aurelia FinTech — Institutional CRM',
        dealAmountCents: 5200000,
      })
      .expect(201);
    const dealId = convertRes.body.data.deal.id as string;
    expect(convertRes.body.data.leadStatus).toBe('CONVERTED');
    expect(convertRes.body.data.company.name).toBe('Aurelia FinTech');

    // Double conversion blocked with 409
    await request(server)
      .post(`/api/v1/leads/${leadId}/convert`)
      .set('Authorization', `Bearer ${token}`)
      .send({ createDeal: true })
      .expect(409);

    // 3. Kanban board + Closed Lost validation
    const boardRes = await request(server)
      .get('/api/v1/deals/board')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    const stages = boardRes.body.data.columns.map((c: { stage: { id: string; isLostStage: boolean; isWonStage: boolean } }) => c.stage);
    const lostStage = stages.find((s: { isLostStage: boolean }) => s.isLostStage);
    const proposalStage = stages[3];

    // Move to Closed Lost without lostReason -> 422 LOST_REASON_REQUIRED
    const lostFail = await request(server)
      .patch(`/api/v1/deals/${dealId}/stage`)
      .set('Authorization', `Bearer ${token}`)
      .send({ stageId: lostStage.id, positionInStage: 0 })
      .expect(422);
    expect(lostFail.body.error.code).toBe('LOST_REASON_REQUIRED');

    // Move to Proposal Sent -> 200 OPEN
    const moveOk = await request(server)
      .patch(`/api/v1/deals/${dealId}/stage`)
      .set('Authorization', `Bearer ${token}`)
      .send({ stageId: proposalStage.id, positionInStage: 0 })
      .expect(200);
    expect(moveOk.body.data.stageId).toBe(proposalStage.id);
    expect(moveOk.body.data.status).toBe('OPEN');

    // 4. AI Deal Summary + AI Follow-Up Email Draft (Human Approval Gate)
    const sumRes = await request(server)
      .post(`/api/v1/ai/deals/${dealId}/summary`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(sumRes.body.data.summary.executiveSummary).toContain('Aurelia FinTech');

    const draftRes = await request(server)
      .post('/api/v1/ai/email-drafts/generate')
      .set('Authorization', `Bearer ${token}`)
      .send({ dealId, tone: 'FRIENDLY', goalInstruction: 'confirm Thursday security review' })
      .expect(201);
    expect(draftRes.body.data.draft.status).toBe('DRAFT');
    expect(draftRes.body.data.draft.generatedByAi).toBe(true);
    const draftId = draftRes.body.data.draft.id as string;

    const sendRes = await request(server)
      .post(`/api/v1/emails/drafts/${draftId}/send`)
      .set('Authorization', `Bearer ${token}`)
      .send({})
      .expect(200);
    expect(sendRes.body.data.status).toBe('SENT');
    expect(sendRes.body.data.approvedById).toBeTruthy();
    expect(sendRes.body.data.activityId).toBeTruthy();

    // 5. AI Quota Enforcement + Sandbox Billing Upgrade
    await prisma.organization.update({
      where: { id: orgId },
      data: { aiTokensUsedThisPeriod: 50000 },
    });

    const quotaRes = await request(server)
      .post(`/api/v1/ai/deals/${dealId}/summary`)
      .set('Authorization', `Bearer ${token}`)
      .expect(402);
    expect(quotaRes.body.error.code).toBe('AI_QUOTA_EXCEEDED');

    const upgradeRes = await request(server)
      .post('/api/v1/billing/checkout')
      .set('Authorization', `Bearer ${token}`)
      .send({ targetPlan: 'PRO' })
      .expect(201);
    expect(upgradeRes.body.data.subscription.planTier).toBe('PRO');
    expect(upgradeRes.body.data.subscription.aiTokenMonthlyLimit).toBe(1000000);

    // AI works again after upgrade
    await request(server)
      .post(`/api/v1/ai/deals/${dealId}/summary`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    // 6. CSV Import + Formula-Safe Export
    const csvContent = [
      'First Name,Last Name,Email,Company,Estimated Value',
      '=SUM(A1),LeadOne,lead1@sample.io,Sample Co,15000',
      'Jane,LeadTwo,lead2@sample.io,Sample Two,22000',
      'Bad,EmailRow,not-an-email,Broken Co,5000',
    ].join('\n');

    const importExec = await request(server)
      .post('/api/v1/imports/csv/execute')
      .set('Authorization', `Bearer ${token}`)
      .send({
        filename: 'prospects.csv',
        csvContent,
        entityType: 'LEAD',
        duplicateStrategy: 'SKIP',
        columnMapping: {
          'First Name': 'firstName',
          'Last Name': 'lastName',
          Email: 'email',
          Company: 'companyNameRaw',
          'Estimated Value': 'estimatedValueDollars',
        },
      })
      .expect(202);

    await queue.drainInProcess();
    const jobRes = await request(server)
      .get(`/api/v1/imports/${importExec.body.data.id}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(jobRes.body.data.status).toBe('PARTIAL_FAILURE');
    expect(jobRes.body.data.createdRows).toBe(2);
    expect(jobRes.body.data.errorRows).toHaveLength(1);

    const exportRes = await request(server)
      .get('/api/v1/exports/leads')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(exportRes.text).toContain("'=SUM(A1)");

    // Analytics overview check
    const analyticsRes = await request(server)
      .get('/api/v1/analytics/overview?range=30d')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(analyticsRes.body.data.kpis.openPipelineCents).toBeGreaterThan(0);
  });
});
