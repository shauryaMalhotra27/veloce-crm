# VeloceCRM — Development Roadmap

**Estimated Total Scope:** 6 Incremental, Independently Verifiable Phases  
**Execution Principle:** Complete backend contracts, database migrations, and tests for each phase before wiring UI screens; verify every phase end-to-end before starting the next.

---

## Phase 1: Foundation, Auth, Multi-Tenancy & Database Core
- **Objective:** Establish the NestJS + Next.js 16 monorepo skeleton, Prisma 7 dual-mode PostgreSQL (`PGlite` local / `pg` prod), JWT auth with refresh rotation, RBAC, and tenant isolation.
- **Tasks:**
  1. Initialize `backend/` (NestJS 11, Zod config validation, Pino logger, Helmet, CORS, Throttler, global exception envelope) and `frontend/` (Next.js 16 App Router, Tailwind v4, shadcn/ui base tokens).
  2. Author `prisma/schema.prisma` & `prisma.config.ts` with all 19 entities, enums, constraints, and indexes; configure `PrismaService` for automatic `PGlite` local vs `pg` production selection.
  3. Implement `AuthModule` (`register`, `login`, `refresh` family rotation, `logout`, `switch-org`, `me`), `OrganizationsModule` (memberships, invites, audit log), and `TenantMembershipGuard` + `RolesGuard`.
  4. Build `prisma/seed.ts` with Northstar Digital Studio demo dataset (4 roles, 6 companies, 12 leads, 10 deals, tasks, activities, drafts).
  5. Build Next.js login/register pages, auth token interceptor, and protected App Shell (`Sidebar`, `Topbar`, `OrgSwitcher`).
- **Dependencies:** Node 26, `@electric-sql/pglite`, Prisma 7 CLI, `bcryptjs`.
- **Expected Deliverables:** Working `/api/v1/health`, `/auth/*`, `/org/*`, seeded local PGlite DB, and authenticated Next.js dashboard shell.
- **Acceptance Criteria:** Cross-org access attempt returns `404`; revoked refresh token replay invalidates family; `VIEWER` role receives `403` on write endpoints; unit + integration auth tests pass.

---

## Phase 2: Core CRM Entities, Kanban Pipeline & Activity Timeline
- **Objective:** Deliver full CRUD for Companies, Leads, Contacts, Deals, Pipelines, Tasks, and the unified Activity Timeline.
- **Tasks:**
  1. Implement `CompaniesModule`, `LeadsModule` (including atomic `POST /leads/:id/convert` transaction), and `ContactsModule`.
  2. Implement `PipelinesModule` (custom stage management) and `DealsModule` (`GET /deals/board`, `PATCH /deals/:id/stage` with `lostReason` enforcement and `STAGE_CHANGED` activity logging).
  3. Implement `TasksModule` (overdue/today/upcoming buckets, reminder sweep job via `QueuePort`) and `ActivitiesModule`.
  4. Build Next.js `/leads`, `/contacts`, `/companies`, `/pipeline` (with `@dnd-kit/core` drag-and-drop + accessible stage move dropdown + Deal Inspector Drawer), and `/tasks`.
- **Dependencies:** Phase 1 complete.
- **Expected Deliverables:** End-to-end CRM workflow from lead creation -> conversion -> Kanban stage movement -> task completion.
- **Acceptance Criteria:** Kanban drag-and-drop persists stage & position across page reloads; weighted pipeline calculation matches sum of `amountCents * probability / 100`; atomic lead conversion rolls back cleanly on simulated error.

---

## Phase 3: Email Studio & AI Sales Copilot (`@google/genai` + FinOps + Guardrails)
- **Objective:** Build the Email Template/Draft engine with human approval gate and integrate Gemini AI (`gemini-4-hydrogen` & `gemini-3.5-flash-lite`) with sandbox fallback, prompt versioning, Zod validation, and token/cost metering.
- **Tasks:**
  1. Implement `EmailsModule` (`EmailTemplate` CRUD, `{{variable}}` interpolation, `EmailDraft` lifecycle, Resend adapter + local `OutboxLogMailerAdapter`).
  2. Implement `AiModule`: Prompt Registry (`v1.x.0`), `@google/genai` client, deterministic `AiSandboxEngine` fallback, Zod output validators, `evidenceActivityIds` cross-checker, `QuotaGuard`, and `AiExecutionLog` recorder.
  3. Implement `/ai/leads/:id/score`, `/ai/leads/batch-score` (via `QueuePort`), `/ai/deals/:id/summary`, `/ai/contacts/:id/summary`, `/ai/email-drafts/generate`, and `/ai/usage`.
  4. Build `/emails` studio UI, Deal/Contact AI Copilot panel, and `/settings/ai-usage` telemetry view.
- **Dependencies:** Phase 2 complete.
- **Expected Deliverables:** Grounded AI scoring, summaries, and draft generation with zero auto-send capability and complete token/cost audit trail.
- **Acceptance Criteria:** Malformed AI JSON triggers validation recovery/fallback; AI draft cannot reach `SENT` without explicit `POST /emails/drafts/:id/send`; token limit reached returns `402` and blocks additional generation.

---

## Phase 4: CSV Import/Export, Analytics & Subscription Billing
- **Objective:** Deliver background CSV ingestion & safe CSV export, Recharts executive analytics, and Stripe/Sandbox subscription billing.
- **Tasks:**
  1. Implement `ImportsModule` (CSV preview parser, column validation, `QueuePort` background worker creating leads with duplicate skipping/updating, error report generation, formula-safe CSV export).
  2. Implement `AnalyticsModule` (SQL aggregations cached via `CachePort` for overview KPIs, monthly won trend, conversion funnel, rep leaderboard, source ROI).
  3. Implement `BillingModule` (Free/Pro/Team limits, `QuotaGuard` for seats & leads, Stripe Checkout + signed webhook processor + Sandbox upgrade simulator + `BillingInvoice` list).
  4. Build `/leads/import`, `/analytics`, `/settings/team`, `/settings/pipeline`, and `/settings/billing` pages.
- **Dependencies:** Phase 3 complete.
- **Expected Deliverables:** Complete SaaS commercial feature set matching `REQUIREMENTS.md`.
- **Acceptance Criteria:** Importing 100-row CSV with 5 malformed emails completes async job with `createdRows=95`, `errorRows=5`; CSV export neutralizes `=CMD(...)` injection; upgrading from Free to Pro increases `aiMonthlyTokenLimit` from 50,000 to 1,000,000.

---

## Phase 5: Hardening, Automated Testing & Accessibility Audit
- **Objective:** Achieve zero-regression reliability across API, UI, security, and accessibility.
- **Tasks:**
  1. Complete Jest unit & NestJS Supertest integration suite against embedded PGlite test database.
  2. Author Playwright end-to-end suite covering registration/login, RBAC restrictions, Kanban move, lead conversion, AI scoring/summary/draft approval, CSV import, and billing upgrade across desktop (`1440px`) and mobile (`390px`) viewports.
  3. Audit WCAG 2.1 AA contrast, keyboard navigation, and console/network cleanliness (zero hydration warnings, zero `5xx` errors).
- **Dependencies:** Phase 4 complete.
- **Expected Deliverables:** Passing unit, integration, and Playwright E2E test suites with verified screenshots.
- **Acceptance Criteria:** 100% pass rate on CI test scripts (`npm test`, `npm run test:e2e`, `npm run typecheck`, `npm run lint`).

---

## Phase 6: Production Deployment, Documentation & Portfolio Packaging
- **Objective:** Finalize operational readiness, deployment templates, and freelance-ready portfolio documentation.
- **Tasks:**
  1. Write root `README.md`, `ENVIRONMENT_VARIABLES.md`, `DEPLOYMENT_GUIDE.md`, and multi-stage `Dockerfile` + `docker-compose.yml` for production PostgreSQL + Redis.
  2. Configure GitHub Actions CI workflow (lint, typecheck, Prisma validate, unit/integration tests, Playwright smoke).
  3. Verify clean start from fresh clone (`npm install && npx prisma db push && npm run seed && npm run build`).
- **Dependencies:** Phase 5 complete.
- **Expected Deliverables:** Deployable production package with full operational docs and recorded walkthrough screenshots.
- **Acceptance Criteria:** Fresh setup runs cleanly with zero undocumented manual steps.
