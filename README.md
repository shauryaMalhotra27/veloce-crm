# VeloceCRM — AI-Powered Multi-Tenant CRM & Sales Management Platform

> Commercial-grade B2B revenue workbench uniting lead qualification, Kanban deal forecasting, follow-up task automation, human-approved outreach, and grounded Gemini AI Sales Copilot in one multi-tenant SaaS platform.

---

## Freelancer Portfolio Case Study

### Business Problem
Small businesses, agencies, and high-velocity sales teams often lose qualified deals between scattered spreadsheets, disconnected email threads, and bloated enterprise CRMs. Sales reps spend excessive time summarizing past calls and drafting repetitive follow-ups without clear lead prioritization.

### Solution & Architecture
**VeloceCRM** pairs a server-first **Next.js 16 App Router** frontend with a modular **NestJS 11** backend and **Prisma 7** data layer:
- **Zero-Daemon Local & Production PostgreSQL Parity:** Uses `@electric-sql/pglite` + `pglite-prisma-adapter` for zero-infrastructure local/test runs while running the exact same PostgreSQL schema and SQL migrations (`@prisma/adapter-pg`) in production.
- **Grounded Gemini AI Copilot (`@google/genai`):** Implements prompt versioning (`crm.lead_score@v1.2.0`, `crm.customer_summary@v1.1.0`, `crm.followup_email@v1.3.0`), Zod structured output validation, timeline `evidenceActivityIds` cross-checking against hallucination, monthly token quotas, USD micro-cost FinOps telemetry, and a deterministic `AiSandboxEngine` fallback when `GEMINI_API_KEY` is omitted.
- **Human-in-the-Loop Outreach Gate:** AI-generated follow-up emails are strictly saved as `DRAFT` records and never dispatched until a sales rep reviews, edits, and triggers explicit approval (`POST /api/v1/emails/drafts/:id/send`).
- **Multi-Tenant Security:** Enforces JWT access tokens with rotating `HttpOnly` refresh token family replay detection, 5-role RBAC (`OWNER`, `ADMIN`, `MANAGER`, `REP`, `VIEWER`), Helmet headers, rate limiting, and `404` non-enumerating cross-tenant guards.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, TanStack Query, `@dnd-kit/core`, Recharts |
| Backend | NestJS 11, TypeScript, Zod, Pino Logger, Helmet, Swagger OpenAPI (`/api/docs`) |
| Database | PostgreSQL 16 (Production via `@prisma/adapter-pg`), Prisma 7, Embedded PGlite (Local dev/test) |
| Queue & Cache | BullMQ + Redis 7 (Production), In-Process FIFO Queue & TTL Memory Cache (Local fallback) |
| AI | Google Gemini API (`@google/genai`: `gemini-4-hydrogen`, `gemini-3.5-flash-lite`) + Deterministic Sandbox |
| Billing & Email | Stripe Checkout / Webhook + Sandbox Plan Upgrade, Resend API + Local Outbox |
| Testing | Jest + Supertest (Unit & PGlite Integration), Playwright Chromium E2E |

---

## Quick Start (Local Development — Zero External Services Required)

### 1. Backend Setup (`http://localhost:4000`)
```bash
cd backend
cp .env.example .env
npm install
npm run db:setup        # Generates Prisma Client, migrates PGlite, and seeds demo workspace
npm run start:dev
```
API OpenAPI docs: `http://localhost:4000/api/docs`

### 2. Frontend Setup (`http://localhost:3000`)
```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

### 3. Run Automated Verification
```bash
# Backend unit + PGlite integration tests
cd backend && npm run typecheck && npm run lint && npm run build && npm test

# Frontend E2E Playwright tests (with backend + frontend running)
cd frontend && npm run test:e2e
```

---

## Screenshots & Verified Flows

| Screen | Preview |
|---|---|
| **Revenue Overview Dashboard** — KPIs, pipeline trajectory & follow-up queue | ![Revenue Overview](screenshots/01-overview-desktop.png) |
| **Leads Directory** — AI qualification scores & pipeline conversion | ![Leads Directory](screenshots/02-leads-directory.png) |
| **Sales Pipeline Kanban** — Drag-and-drop stages & weighted forecast | ![Sales Pipeline Kanban](screenshots/03-pipeline-kanban.png) |
| **Deal AI Copilot** — Grounded executive brief & next best action | ![Deal AI Copilot](screenshots/04-deal-ai-copilot.png) |
| **Human-Approved Email Studio** — AI outreach draft review gate | ![Email Approval Studio](screenshots/05-email-studio.png) |
| **AI FinOps & Prompt Audit Logs** — Token consumption & cost telemetry | ![AI FinOps Logs](screenshots/06-ai-finops.png) |
| **Mobile Responsive Pipeline (`390x844`)** | ![Mobile Pipeline](screenshots/07-pipeline-mobile.png) |

---

## Documentation Index
- [PROJECT_OVERVIEW.md](./PROJECT_OVERVIEW.md) — Business vision, personas, and use cases
- [REQUIREMENTS.md](./REQUIREMENTS.md) — Functional/non-functional specs & RBAC matrix
- [SYSTEM_ARCHITECTURE.md](./SYSTEM_ARCHITECTURE.md) — Architecture diagrams, AI guardrails & security
- [DATABASE_DESIGN.md](./DATABASE_DESIGN.md) — 19-table relational schema, indexes & constraints
- [API_SPECIFICATION.md](./API_SPECIFICATION.md) — REST contracts & error envelope
- [UI_UX_PLAN.md](./UI_UX_PLAN.md) — Design system tokens, screens & accessibility
- [DEVELOPMENT_ROADMAP.md](./DEVELOPMENT_ROADMAP.md) — Phased implementation plan
- [TESTING_STRATEGY.md](./TESTING_STRATEGY.md) — Unit, integration & E2E verification strategy
- [FEATURES.md](./FEATURES.md) | [DEMO_DATA.md](./DEMO_DATA.md) | [DEPLOYMENT.md](./DEPLOYMENT.md) | [CHANGELOG.md](./CHANGELOG.md)
