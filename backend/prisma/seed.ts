import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PrismaPg } from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';
import { Pool } from 'pg';
import { PrismaPGlite } from 'pglite-prisma-adapter';
import { PrismaClient } from '../src/generated/prisma/client';
import { DEFAULT_PIPELINE_STAGES } from '../src/modules/auth/auth.service';
import { runPgliteMigrations } from './migrate-pglite';

async function createSeedClient() {
  const url = process.env.DATABASE_URL ?? 'pglite://./data/veloce-pglite';
  if (url.startsWith('pglite://')) {
    await runPgliteMigrations(url);
    const dataDir = path.resolve(process.cwd(), url.replace('pglite://', ''));
    fs.mkdirSync(dataDir, { recursive: true });
    const pglite = new PGlite(dataDir);
    await pglite.waitReady;
    const prisma = new PrismaClient({ adapter: new PrismaPGlite(pglite) });
    return {
      prisma,
      close: async () => {
        await prisma.$disconnect();
        await pglite.close();
      },
    };
  }
  const pool = new Pool({ connectionString: url });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  return {
    prisma,
    close: async () => {
      await prisma.$disconnect();
      await pool.end();
    },
  };
}

async function seed() {
  const { prisma, close } = await createSeedClient();
  try {
    const existingOrg = await prisma.organization.findUnique({ where: { slug: 'northstar-digital' } });
    if (existingOrg) {
      console.log('Seed data already exists for northstar-digital; skipping duplicate seed.');
      return;
    }

    const passwordHash = await bcrypt.hash('DemoUser123!', 12);
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 60 * 60 * 1000);
    const daysFromNow = (d: number) => new Date(now.getTime() + d * 24 * 60 * 60 * 1000);

    // Users
    const [alex, priya, marcus, elena] = await Promise.all([
      prisma.user.create({ data: { email: 'alex.mercer@northstar.io', fullName: 'Alex Mercer', passwordHash, lastLoginAt: now } }),
      prisma.user.create({ data: { email: 'priya.nair@northstar.io', fullName: 'Priya Nair', passwordHash, lastLoginAt: daysAgo(1) } }),
      prisma.user.create({ data: { email: 'marcus.cole@northstar.io', fullName: 'Marcus Cole', passwordHash, lastLoginAt: daysAgo(1) } }),
      prisma.user.create({ data: { email: 'elena.rostova@northstar.io', fullName: 'Elena Rostova', passwordHash, lastLoginAt: daysAgo(2) } }),
    ]);

    // Primary Demo Organization: Northstar Digital Studio (PRO Plan)
    const org = await prisma.organization.create({
      data: {
        name: 'Northstar Digital Studio',
        slug: 'northstar-digital',
        planTier: 'PRO',
        billingEmail: 'billing@northstar.io',
        aiMonthlyTokenLimit: 1000000,
        aiTokensUsedThisPeriod: 18420,
        defaultCurrency: 'USD',
        timezone: 'America/New_York',
      },
    });

    await prisma.membership.createMany({
      data: [
        { organizationId: org.id, userId: alex.id, role: 'OWNER', status: 'ACTIVE' },
        { organizationId: org.id, userId: priya.id, role: 'MANAGER', status: 'ACTIVE', invitedById: alex.id },
        { organizationId: org.id, userId: marcus.id, role: 'REP', status: 'ACTIVE', invitedById: alex.id },
        { organizationId: org.id, userId: elena.id, role: 'VIEWER', status: 'ACTIVE', invitedById: alex.id },
      ],
    });

    const sub = await prisma.subscription.create({
      data: {
        organizationId: org.id,
        planTier: 'PRO',
        status: 'ACTIVE',
        seatLimit: 10,
        leadLimit: 10000,
        aiTokenMonthlyLimit: 1000000,
        currentPeriodStart: monthStart,
        currentPeriodEnd: daysFromNow(25),
      },
    });

    await prisma.billingInvoice.create({
      data: {
        organizationId: org.id,
        subscriptionId: sub.id,
        amountCents: 2900,
        currency: 'USD',
        status: 'PAID',
        periodStart: monthStart,
        periodEnd: daysFromNow(25),
        paidAt: monthStart,
      },
    });

    // Secondary Workspace for Multi-Org Switching & Tenant Isolation Tests
    const secondOrg = await prisma.organization.create({
      data: {
        name: 'Apex Advisory Partners',
        slug: 'apex-advisory',
        planTier: 'FREE',
        billingEmail: 'ops@apexadvisory.io',
        aiMonthlyTokenLimit: 50000,
      },
    });
    await prisma.membership.create({
      data: { organizationId: secondOrg.id, userId: alex.id, role: 'ADMIN', status: 'ACTIVE' },
    });
    await prisma.subscription.create({
      data: {
        organizationId: secondOrg.id,
        planTier: 'FREE',
        status: 'ACTIVE',
        seatLimit: 2,
        leadLimit: 500,
        aiTokenMonthlyLimit: 50000,
        currentPeriodStart: monthStart,
        currentPeriodEnd: daysFromNow(25),
      },
    });
    const secondPipe = await prisma.pipeline.create({
      data: { organizationId: secondOrg.id, name: 'Advisory Pipeline', isDefault: true },
    });
    for (const s of DEFAULT_PIPELINE_STAGES) {
      await prisma.pipelineStage.create({ data: { organizationId: secondOrg.id, pipelineId: secondPipe.id, ...s } });
    }

    // Pipeline & Stages for Northstar Digital Studio
    const pipeline = await prisma.pipeline.create({
      data: { organizationId: org.id, name: 'Default B2B Sales', isDefault: true },
    });
    const stages = [];
    for (const s of DEFAULT_PIPELINE_STAGES) {
      stages.push(
        await prisma.pipelineStage.create({
          data: { organizationId: org.id, pipelineId: pipeline.id, ...s },
        }),
      );
    }
    const [stLeadIn, stQualified, stDiscovery, stProposal, stNegotiation, stWon, stLost] = stages;

    // 6 Companies
    const companies = await Promise.all([
      prisma.company.create({ data: { organizationId: org.id, ownerId: alex.id, name: 'Kestrel Logistics', domain: 'kestrellogistics.io', industry: 'Supply Chain', sizeBand: '51-200', annualRevenueCents: BigInt(1850000000), city: 'Chicago', country: 'USA' } }),
      prisma.company.create({ data: { organizationId: org.id, ownerId: priya.id, name: 'Aurelia FinTech', domain: 'aureliafin.com', industry: 'Financial Services', sizeBand: '51-200', annualRevenueCents: BigInt(2400000000), city: 'New York', country: 'USA' } }),
      prisma.company.create({ data: { organizationId: org.id, ownerId: marcus.id, name: 'Bluepeak Health', domain: 'bluepeakhealth.org', industry: 'Healthcare SaaS', sizeBand: '11-50', annualRevenueCents: BigInt(620000000), city: 'Boston', country: 'USA' } }),
      prisma.company.create({ data: { organizationId: org.id, ownerId: alex.id, name: 'Veridian Retail', domain: 'veridianretail.com', industry: 'E-commerce', sizeBand: '51-200', annualRevenueCents: BigInt(1400000000), city: 'Austin', country: 'USA' } }),
      prisma.company.create({ data: { organizationId: org.id, ownerId: marcus.id, name: 'Cinder Robotics', domain: 'cinderrobotics.ai', industry: 'Industrial Automation', sizeBand: '11-50', annualRevenueCents: BigInt(890000000), city: 'San Jose', country: 'USA' } }),
      prisma.company.create({ data: { organizationId: org.id, ownerId: priya.id, name: 'Harborline Media', domain: 'harborlinemedia.co', industry: 'Digital Publishing', sizeBand: '11-50', annualRevenueCents: BigInt(510000000), city: 'Seattle', country: 'USA' } }),
    ]);
    const [kestrel, aurelia, bluepeak, veridian, cinder, harborline] = companies;

    // 8 Contacts
    const contacts = await Promise.all([
      prisma.contact.create({ data: { organizationId: org.id, companyId: kestrel.id, ownerId: alex.id, firstName: 'Siddharth', lastName: 'Patel', email: 's.patel@kestrellogistics.io', phone: '+1-312-555-0142', jobTitle: 'VP of Operations', lifecycleStage: 'OPPORTUNITY', lastContactedAt: daysAgo(1) } }),
      prisma.contact.create({ data: { organizationId: org.id, companyId: aurelia.id, ownerId: priya.id, firstName: 'Claire', lastName: 'Vance', email: 'claire.vance@aureliafin.com', phone: '+1-212-555-0188', jobTitle: 'Head of Revenue Ops', lifecycleStage: 'OPPORTUNITY', lastContactedAt: daysAgo(2) } }),
      prisma.contact.create({ data: { organizationId: org.id, companyId: bluepeak.id, ownerId: marcus.id, firstName: 'Dr. Ethan', lastName: 'Brooks', email: 'ebrooks@bluepeakhealth.org', phone: '+1-617-555-0119', jobTitle: 'Chief Operating Officer', lifecycleStage: 'OPPORTUNITY', lastContactedAt: daysAgo(3) } }),
      prisma.contact.create({ data: { organizationId: org.id, companyId: veridian.id, ownerId: alex.id, firstName: 'Nadia', lastName: 'Alvarez', email: 'nadia@veridianretail.com', phone: '+1-512-555-0193', jobTitle: 'VP of Digital Growth', lifecycleStage: 'CUSTOMER', lastContactedAt: daysAgo(4) } }),
      prisma.contact.create({ data: { organizationId: org.id, companyId: cinder.id, ownerId: marcus.id, firstName: 'Liam', lastName: 'Kowalski', email: 'liam@cinderrobotics.ai', phone: '+1-408-555-0167', jobTitle: 'Director of Commercial Sales', lifecycleStage: 'OPPORTUNITY', lastContactedAt: daysAgo(5) } }),
      prisma.contact.create({ data: { organizationId: org.id, companyId: harborline.id, ownerId: priya.id, firstName: 'Hannah', lastName: 'Chen', email: 'hannah@harborlinemedia.co', phone: '+1-206-555-0174', jobTitle: 'Managing Director', lifecycleStage: 'CUSTOMER', lastContactedAt: daysAgo(6) } }),
      prisma.contact.create({ data: { organizationId: org.id, companyId: kestrel.id, ownerId: alex.id, firstName: 'Omar', lastName: 'Farooq', email: 'o.farooq@kestrellogistics.io', jobTitle: 'IT Security Lead', lifecycleStage: 'OPPORTUNITY' } }),
      prisma.contact.create({ data: { organizationId: org.id, companyId: aurelia.id, ownerId: priya.id, firstName: 'Tessa', lastName: 'Lindqvist', email: 'tessa@aureliafin.com', jobTitle: 'Procurement Manager', lifecycleStage: 'SUBSCRIBER' } }),
    ]);

    // 12 Leads
    const leads = await Promise.all([
      prisma.lead.create({ data: { organizationId: org.id, ownerId: alex.id, firstName: 'Rachel', lastName: 'Kim', email: 'rachel.kim@solarisenergy.io', jobTitle: 'VP of Partnerships', companyNameRaw: 'Solaris Energy Grid', source: 'WEB_FORM', status: 'QUALIFIED', estimatedValueCents: 4200000, aiScore: 91, aiScoreTier: 'HOT', aiLastScoredAt: daysAgo(1), aiScoreRationale: { score: 91, tier: 'HOT', positiveSignals: ['VP-level decision maker', 'High $42,000 ARR estimate', 'Inbound web demo request'], riskFactors: ['Confirm compliance sign-off'], recommendedNextStep: 'Convert lead and schedule architecture review', confidence: 'HIGH', evidenceRefs: ['field:jobTitle', 'field:estimatedValueCents'] }, tags: ['enterprise', 'q4-priority'] } }),
      prisma.lead.create({ data: { organizationId: org.id, ownerId: priya.id, firstName: 'Daniel', lastName: 'Okafor', email: 'd.okafor@meridianfreight.com', jobTitle: 'Head of Sales', companyNameRaw: 'Meridian Freight', source: 'REFERRAL', status: 'CONTACTED', estimatedValueCents: 3100000, aiScore: 84, aiScoreTier: 'HOT', aiLastScoredAt: daysAgo(1), aiScoreRationale: { score: 84, tier: 'HOT', positiveSignals: ['Referred by Kestrel Logistics', 'Head of Sales authority'], riskFactors: ['Legacy CRM migration timeline'], recommendedNextStep: 'Send migration checklist and schedule discovery call', confidence: 'HIGH', evidenceRefs: ['field:source', 'field:jobTitle'] }, tags: ['referral'] } }),
      prisma.lead.create({ data: { organizationId: org.id, ownerId: marcus.id, firstName: 'Sofia', lastName: 'Mendes', email: 'sofia@novaclinic.health', jobTitle: 'Clinic Operations Lead', companyNameRaw: 'NovaClinic Network', source: 'LINKEDIN', status: 'NEW', estimatedValueCents: 1850000, aiScore: 76, aiScoreTier: 'HOT', aiLastScoredAt: daysAgo(2), aiScoreRationale: { score: 76, tier: 'HOT', positiveSignals: ['Multi-site clinic rollout', 'Strong LinkedIn engagement'], riskFactors: ['Budget cycle starts next month'], recommendedNextStep: 'Deliver tailored healthcare CRM walkthrough', confidence: 'MEDIUM', evidenceRefs: ['field:estimatedValueCents'] }, tags: ['healthcare'] } }),
      prisma.lead.create({ data: { organizationId: org.id, ownerId: alex.id, firstName: 'Jonas', lastName: 'Berg', email: 'jonas@nordicwood.co', jobTitle: 'Operations Manager', companyNameRaw: 'NordicWood Supply', source: 'WEB_FORM', status: 'CONTACTED', estimatedValueCents: 1200000, aiScore: 63, aiScoreTier: 'WARM', aiLastScoredAt: daysAgo(2), aiScoreRationale: { score: 63, tier: 'WARM', positiveSignals: ['Inbound inquiry submitted'], riskFactors: ['Mid-level operational title'], recommendedNextStep: 'Identify executive sponsor on discovery call', confidence: 'MEDIUM', evidenceRefs: ['field:source'] }, tags: ['smb'] } }),
      prisma.lead.create({ data: { organizationId: org.id, ownerId: priya.id, firstName: 'Meera', lastName: 'Krishnan', email: 'meera@quantumpay.dev', jobTitle: 'Founder & CEO', companyNameRaw: 'QuantumPay Dev', source: 'OUTBOUND', status: 'NEW', estimatedValueCents: 2600000, aiScore: 79, aiScoreTier: 'HOT', aiLastScoredAt: daysAgo(3), aiScoreRationale: { score: 79, tier: 'HOT', positiveSignals: ['Founder decision authority', 'Active outbound reply'], riskFactors: ['Evaluating 2 competitors'], recommendedNextStep: 'Send competitive TCO comparison & demo link', confidence: 'HIGH', evidenceRefs: ['field:jobTitle'] }, tags: ['fintech'] } }),
      prisma.lead.create({ data: { organizationId: org.id, ownerId: marcus.id, firstName: 'Lucas', lastName: 'Moreau', email: 'l.moreau@ateliercloud.fr', jobTitle: 'Sales Coordinator', companyNameRaw: 'Atelier Cloud', source: 'CSV_IMPORT', status: 'NEW', estimatedValueCents: 450000, aiScore: 49, aiScoreTier: 'WARM', aiLastScoredAt: daysAgo(4), aiScoreRationale: { score: 49, tier: 'WARM', positiveSignals: ['Active email verified'], riskFactors: ['Low deal size estimate'], recommendedNextStep: 'Send concise self-serve Pro trial invite', confidence: 'LOW', evidenceRefs: ['field:estimatedValueCents'] }, tags: ['eu'] } }),
      prisma.lead.create({ data: { organizationId: org.id, ownerId: marcus.id, firstName: 'Trevor', lastName: 'Bates', email: 'tbates@freelanceops.net', jobTitle: 'Independent Consultant', companyNameRaw: 'Bates Ops', source: 'MANUAL', status: 'UNQUALIFIED', estimatedValueCents: 120000, aiScore: 28, aiScoreTier: 'COLD', aiLastScoredAt: daysAgo(5), aiScoreRationale: { score: 28, tier: 'COLD', positiveSignals: ['Valid contact email'], riskFactors: ['Single-seat low ACV fit', 'No reply to initial note'], recommendedNextStep: 'Keep in automated nurture newsletter', confidence: 'LOW', evidenceRefs: ['field:estimatedValueCents'] }, tags: ['nurture'] } }),
      prisma.lead.create({ data: { organizationId: org.id, ownerId: alex.id, firstName: 'Priyanka', lastName: 'Desai', email: 'priyanka@velocityretail.in', jobTitle: 'Director of Growth', companyNameRaw: 'Velocity Retail', source: 'WEB_FORM', status: 'NEW', estimatedValueCents: 2100000, tags: ['unscored', 'retail'] } }),
      prisma.lead.create({ data: { organizationId: org.id, ownerId: priya.id, firstName: 'Kevin', lastName: 'Wu', email: 'kwu@stratoslabs.ai', jobTitle: 'VP Engineering', companyNameRaw: 'Stratos Labs', source: 'REFERRAL', status: 'QUALIFIED', estimatedValueCents: 3600000, tags: ['ai-native'] } }),
      prisma.lead.create({ data: { organizationId: org.id, ownerId: marcus.id, firstName: 'Amira', lastName: 'Hassan', email: 'amira@gulfbuild.ae', jobTitle: 'Commercial Director', companyNameRaw: 'GulfBuild Materials', source: 'LINKEDIN', status: 'CONTACTED', estimatedValueCents: 2950000, aiScore: 68, aiScoreTier: 'WARM', aiLastScoredAt: daysAgo(2), aiScoreRationale: { score: 68, tier: 'WARM', positiveSignals: ['Senior commercial title', '$29.5k scope'], riskFactors: ['Requires multi-currency verification'], recommendedNextStep: 'Share multi-currency roadmap brief', confidence: 'MEDIUM', evidenceRefs: ['field:jobTitle'] }, tags: ['emea'] } }),
      prisma.lead.create({ data: { organizationId: org.id, companyId: kestrel.id, ownerId: alex.id, firstName: 'Siddharth', lastName: 'Patel', email: 's.patel@kestrellogistics.io', jobTitle: 'VP of Operations', companyNameRaw: 'Kestrel Logistics', source: 'WEB_FORM', status: 'CONVERTED', estimatedValueCents: 4800000, aiScore: 93, aiScoreTier: 'HOT', convertedContactId: contacts[0].id, convertedAt: daysAgo(12) } }),
      prisma.lead.create({ data: { organizationId: org.id, companyId: aurelia.id, ownerId: priya.id, firstName: 'Claire', lastName: 'Vance', email: 'claire.vance@aureliafin.com', jobTitle: 'Head of Revenue Ops', companyNameRaw: 'Aurelia FinTech', source: 'REFERRAL', status: 'CONVERTED', estimatedValueCents: 5200000, aiScore: 89, aiScoreTier: 'HOT', convertedContactId: contacts[1].id, convertedAt: daysAgo(18) } }),
    ]);

    // 10 Deals spanning all stages + historical closed-won across 4 months for rich Recharts charts
    const deals = await Promise.all([
      prisma.deal.create({ data: { organizationId: org.id, pipelineId: pipeline.id, stageId: stLeadIn.id, companyId: cinder.id, primaryContactId: contacts[4].id, ownerId: marcus.id, title: 'Cinder Robotics — Partner Portal CRM', amountCents: 2200000, probability: 10, status: 'OPEN', expectedCloseDate: daysFromNow(45), positionInStage: 0 } }),
      prisma.deal.create({ data: { organizationId: org.id, pipelineId: pipeline.id, stageId: stQualified.id, companyId: bluepeak.id, primaryContactId: contacts[2].id, ownerId: marcus.id, title: 'Bluepeak Health — Clinic Onboarding Suite', amountCents: 3450000, probability: 25, status: 'OPEN', expectedCloseDate: daysFromNow(30), positionInStage: 0 } }),
      prisma.deal.create({ data: { organizationId: org.id, pipelineId: pipeline.id, stageId: stQualified.id, companyId: harborline.id, primaryContactId: contacts[5].id, ownerId: priya.id, title: 'Harborline Media — Ad Sales Expansion', amountCents: 1950000, probability: 25, status: 'OPEN', expectedCloseDate: daysFromNow(28), positionInStage: 1 } }),
      prisma.deal.create({ data: { organizationId: org.id, pipelineId: pipeline.id, stageId: stDiscovery.id, companyId: veridian.id, primaryContactId: contacts[3].id, ownerId: alex.id, title: 'Veridian Retail — B2B Wholesale Desk', amountCents: 3800000, probability: 40, status: 'OPEN', expectedCloseDate: daysFromNow(22), positionInStage: 0 } }),
      prisma.deal.create({ data: { organizationId: org.id, pipelineId: pipeline.id, stageId: stProposal.id, companyId: kestrel.id, primaryContactId: contacts[0].id, ownerId: alex.id, title: 'Kestrel Logistics — Fleet CRM Rollout', amountCents: 4800000, probability: 65, status: 'OPEN', expectedCloseDate: daysFromNow(14), positionInStage: 0 } }),
      prisma.deal.create({ data: { organizationId: org.id, pipelineId: pipeline.id, stageId: stProposal.id, companyId: aurelia.id, primaryContactId: contacts[1].id, ownerId: priya.id, title: 'Aurelia FinTech — Institutional Pipeline', amountCents: 5200000, probability: 65, status: 'OPEN', expectedCloseDate: daysFromNow(18), positionInStage: 1 } }),
      prisma.deal.create({ data: { organizationId: org.id, pipelineId: pipeline.id, stageId: stNegotiation.id, companyId: kestrel.id, primaryContactId: contacts[6].id, ownerId: alex.id, title: 'Kestrel Security & SSO Add-On', amountCents: 3450000, probability: 85, status: 'OPEN', expectedCloseDate: daysFromNow(7), positionInStage: 0 } }),
      // Closed Won deals across recent months
      prisma.deal.create({ data: { organizationId: org.id, pipelineId: pipeline.id, stageId: stWon.id, companyId: veridian.id, primaryContactId: contacts[3].id, ownerId: alex.id, title: 'Veridian Retail — Core CRM Seat Rollout', amountCents: 3800000, probability: 100, status: 'WON', actualCloseDate: now, positionInStage: 0 } }),
      prisma.deal.create({ data: { organizationId: org.id, pipelineId: pipeline.id, stageId: stWon.id, companyId: harborline.id, primaryContactId: contacts[5].id, ownerId: priya.id, title: 'Harborline Media — Revenue Hub Annual', amountCents: 3200000, probability: 100, status: 'WON', actualCloseDate: daysAgo(35), positionInStage: 1 } }),
      prisma.deal.create({ data: { organizationId: org.id, pipelineId: pipeline.id, stageId: stLost.id, companyId: cinder.id, primaryContactId: contacts[4].id, ownerId: marcus.id, title: 'Cinder Robotics — Legacy Pilot', amountCents: 1500000, probability: 0, status: 'LOST', lostReason: 'Budget frozen until Q1 fiscal reset', actualCloseDate: daysAgo(20), positionInStage: 0 } }),
    ]);

    // 10 Tasks (overdue + today + upcoming + completed)
    await prisma.task.createMany({
      data: [
        { organizationId: org.id, assigneeId: alex.id, createdById: alex.id, dealId: deals[4].id, contactId: contacts[0].id, title: 'Send revised SOW to Kestrel procurement', taskType: 'EMAIL', priority: 'URGENT', status: 'TODO', dueAt: daysAgo(2), reminderAt: daysAgo(2) },
        { organizationId: org.id, assigneeId: priya.id, createdById: priya.id, dealId: deals[5].id, contactId: contacts[1].id, title: 'Follow up with Claire on SOC2 security packet', taskType: 'CALL', priority: 'HIGH', status: 'TODO', dueAt: daysAgo(1) },
        { organizationId: org.id, assigneeId: marcus.id, createdById: priya.id, dealId: deals[1].id, contactId: contacts[2].id, title: 'Prepare HIPAA workflow demo for Bluepeak', taskType: 'DEMO', priority: 'HIGH', status: 'IN_PROGRESS', dueAt: now },
        { organizationId: org.id, assigneeId: alex.id, createdById: alex.id, leadId: leads[0].id, title: 'Convert Rachel Kim (Solaris) to Deal', taskType: 'FOLLOW_UP', priority: 'HIGH', status: 'TODO', dueAt: daysFromNow(1) },
        { organizationId: org.id, assigneeId: priya.id, createdById: alex.id, leadId: leads[1].id, title: 'Discovery call with Meridian Freight', taskType: 'MEETING', priority: 'MEDIUM', status: 'TODO', dueAt: daysFromNow(2) },
        { organizationId: org.id, assigneeId: marcus.id, createdById: marcus.id, dealId: deals[0].id, title: 'Share API integration brief with Cinder', taskType: 'EMAIL', priority: 'MEDIUM', status: 'TODO', dueAt: daysFromNow(4) },
        { organizationId: org.id, assigneeId: alex.id, createdById: alex.id, dealId: deals[6].id, title: 'Confirm SSO metadata URL with Omar', taskType: 'CALL', priority: 'URGENT', status: 'TODO', dueAt: now },
        { organizationId: org.id, assigneeId: alex.id, createdById: alex.id, dealId: deals[4].id, title: 'Initial scoping call completed', taskType: 'CALL', priority: 'MEDIUM', status: 'COMPLETED', dueAt: daysAgo(6), completedAt: daysAgo(6) },
        { organizationId: org.id, assigneeId: priya.id, createdById: priya.id, dealId: deals[8].id, title: 'Countersign annual agreement', taskType: 'OTHER', priority: 'LOW', status: 'COMPLETED', dueAt: daysAgo(35), completedAt: daysAgo(35) },
        { organizationId: org.id, assigneeId: marcus.id, createdById: marcus.id, leadId: leads[2].id, title: 'Research NovaClinic multi-site structure', taskType: 'FOLLOW_UP', priority: 'LOW', status: 'TODO', dueAt: daysFromNow(5) },
      ],
    });

    // 14+ Realistic Activities
    await prisma.activity.createMany({
      data: [
        { organizationId: org.id, actorId: alex.id, dealId: deals[4].id, contactId: contacts[0].id, activityType: 'CALL_LOGGED', subject: 'Executive scoping call with Siddharth Patel (14 regional hubs)', body: 'Confirmed 40 dispatch supervisors need pipeline visibility and automated follow-up reminders within 30 days.', occurredAt: daysAgo(3) },
        { organizationId: org.id, actorId: alex.id, dealId: deals[4].id, contactId: contacts[0].id, activityType: 'STAGE_CHANGED', subject: 'Moved "Kestrel Logistics — Fleet CRM Rollout" from Discovery to Proposal Sent', occurredAt: daysAgo(2) },
        { organizationId: org.id, actorId: priya.id, dealId: deals[5].id, contactId: contacts[1].id, activityType: 'NOTE', subject: 'Aurelia FinTech compliance checklist review', body: 'Claire requested multi-tenant RBAC audit trail details and invoice export guarantees.', occurredAt: daysAgo(2) },
        { organizationId: org.id, actorId: marcus.id, dealId: deals[1].id, contactId: contacts[2].id, activityType: 'CALL_LOGGED', subject: 'Clinic intake workflow walkthrough with Dr. Brooks', body: 'Team wants AI follow-up templates reviewed by coordinators before sending.', occurredAt: daysAgo(3) },
        { organizationId: org.id, actorId: alex.id, leadId: leads[0].id, activityType: 'AI_SCORED', subject: 'AI scored lead 91/100 (HOT)', body: 'High ACV partnership fit and VP decision-maker authority.', occurredAt: daysAgo(1) },
        { organizationId: org.id, actorId: alex.id, dealId: deals[7].id, contactId: contacts[3].id, activityType: 'STAGE_CHANGED', subject: 'Closed Won: Veridian Retail — Core CRM Seat Rollout ($38,000)', occurredAt: now },
        { organizationId: org.id, actorId: priya.id, dealId: deals[8].id, contactId: contacts[5].id, activityType: 'EMAIL_SENT', subject: 'Sent email: Welcome to VeloceCRM Annual Plan', occurredAt: daysAgo(35) },
        { organizationId: org.id, actorId: alex.id, dealId: deals[6].id, contactId: contacts[6].id, activityType: 'NOTE', subject: 'Security architecture review passed', body: 'Omar approved JWT rotation and PGlite/PostgreSQL encryption posture.', occurredAt: daysAgo(1) },
      ],
    });

    // 4 Email Templates & 3 Email Drafts
    const templates = await Promise.all([
      prisma.emailTemplate.create({ data: { organizationId: org.id, createdById: alex.id, name: 'Discovery Call Follow-Up', category: 'FOLLOW_UP', subjectTemplate: 'Next steps for {{deal_title}}', bodyTemplate: 'Hi {{first_name}},\n\nThank you for walking through {{company_name}}\'s revenue goals today. Here is the summary of milestones we discussed.\n\nBest,\n{{sender_name}}', variables: ['first_name', 'company_name', 'deal_title', 'sender_name'] } }),
      prisma.emailTemplate.create({ data: { organizationId: org.id, createdById: priya.id, name: 'Proposal & Security Review', category: 'PROPOSAL', subjectTemplate: '{{company_name}} — Proposal & Security Packet', bodyTemplate: 'Hi {{first_name}},\n\nAttached is the tailored rollout proposal for {{deal_title}} ({{deal_amount}}). Let me know if Thursday works to review.\n\nBest,\n{{sender_name}}', variables: ['first_name', 'company_name', 'deal_title', 'deal_amount', 'sender_name'] } }),
      prisma.emailTemplate.create({ data: { organizationId: org.id, createdById: marcus.id, name: 'Warm Inbound Introduction', category: 'COLD_OUTREACH', subjectTemplate: 'Quick question regarding {{company_name}}', bodyTemplate: 'Hi {{first_name}},\n\nI saw your inquiry for {{company_name}} and would love to learn how your team currently tracks pipeline follow-ups.\n\nBest,\n{{sender_name}}', variables: ['first_name', 'company_name', 'sender_name'] } }),
      prisma.emailTemplate.create({ data: { organizationId: org.id, createdById: alex.id, name: 'Executive Quarterly Check-In', category: 'CHECK_IN', subjectTemplate: 'Checking in on {{company_name}} Q4 rollout', bodyTemplate: 'Hi {{first_name}},\n\nChecking in to confirm our timeline for {{company_name}}. Happy to jump on a 15-minute call anytime.\n\nBest,\n{{sender_name}}', variables: ['first_name', 'company_name', 'sender_name'] } }),
    ]);

    await prisma.emailDraft.createMany({
      data: [
        { organizationId: org.id, authorId: alex.id, templateId: templates[0].id, dealId: deals[4].id, contactId: contacts[0].id, recipientEmail: contacts[0].email, subject: 'Next steps for Kestrel Logistics Fleet CRM Rollout', bodyText: 'Hi Siddharth,\n\nGreat speaking with you about streamlining dispatch visibility across Kestrel Logistics\' 14 regional hubs. I have prepared the 30-day onboarding checklist and would love to review Thursday at 2:00 PM.\n\nBest,\nAlex Mercer', bodyHtml: '<p>Hi Siddharth,</p><p>Great speaking with you about streamlining dispatch visibility across Kestrel Logistics\' 14 regional hubs.</p>', tone: 'FRIENDLY', status: 'DRAFT', generatedByAi: true, aiPromptVersion: 'crm.followup_email@v1.3.0' },
        { organizationId: org.id, authorId: priya.id, templateId: templates[1].id, dealId: deals[5].id, contactId: contacts[1].id, recipientEmail: contacts[1].email, subject: 'Aurelia FinTech — Proposal & Security Packet', bodyText: 'Hi Claire,\n\nPlease find our institutional RBAC and audit trail overview ahead of Friday\'s procurement review.\n\nBest,\nPriya Nair', bodyHtml: '<p>Hi Claire,</p><p>Please find our institutional RBAC and audit trail overview.</p>', tone: 'FORMAL', status: 'DRAFT', generatedByAi: true, aiPromptVersion: 'crm.followup_email@v1.3.0' },
        { organizationId: org.id, authorId: alex.id, templateId: templates[3].id, dealId: deals[7].id, contactId: contacts[3].id, recipientEmail: contacts[3].email, subject: 'Welcome aboard — Veridian Retail Core CRM', bodyText: 'Hi Nadia,\n\nThank you for finalizing the Core CRM Seat Rollout! Your workspace onboarding kicks off Monday.\n\nBest,\nAlex Mercer', bodyHtml: '<p>Hi Nadia,</p><p>Thank you for finalizing the Core CRM Seat Rollout!</p>', tone: 'FRIENDLY', status: 'SENT', generatedByAi: false, approvedById: alex.id, approvedAt: daysAgo(1), sentAt: daysAgo(1), providerMessageId: 'sandbox_seed_veridian_01' },
      ],
    });

    // AI Execution Telemetry Seed Logs
    await prisma.aiExecutionLog.createMany({
      data: [
        { organizationId: org.id, userId: alex.id, feature: 'LEAD_SCORE', promptKey: 'crm.lead_score', promptVersion: 'v1.2.0', modelName: 'gemini-3.5-flash-lite', providerMode: 'SANDBOX', entityType: 'LEAD', entityId: leads[0].id, inputTokens: 390, outputTokens: 155, totalTokens: 545, estimatedCostUsdMicros: 101, latencyMs: 42, status: 'SUCCESS', validationPassed: true, rawOutputJson: { score: 91, tier: 'HOT' } },
        { organizationId: org.id, userId: alex.id, feature: 'FOLLOW_UP_EMAIL', promptKey: 'crm.followup_email', promptVersion: 'v1.3.0', modelName: 'gemini-4-hydrogen', providerMode: 'SANDBOX', entityType: 'DEAL', entityId: deals[4].id, inputTokens: 640, outputTokens: 210, totalTokens: 850, estimatedCostUsdMicros: 518, latencyMs: 68, status: 'SUCCESS', validationPassed: true, rawOutputJson: { subject: 'Next steps for Kestrel Logistics' } },
        { organizationId: org.id, userId: priya.id, feature: 'CUSTOMER_SUMMARY', promptKey: 'crm.customer_summary', promptVersion: 'v1.1.0', modelName: 'gemini-4-hydrogen', providerMode: 'SANDBOX', entityType: 'DEAL', entityId: deals[5].id, inputTokens: 710, outputTokens: 280, totalTokens: 990, estimatedCostUsdMicros: 640, latencyMs: 74, status: 'SUCCESS', validationPassed: true, rawOutputJson: { confidence: 'HIGH' } },
      ],
    });

    console.log('VeloceCRM demo workspace seeded successfully!');
  } finally {
    await close();
  }
}

void seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
