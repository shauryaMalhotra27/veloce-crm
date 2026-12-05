# Changelog — VeloceCRM

## v1.0.0 — 2026-11-27
- **Planning:** Authored complete 8-document technical specification covering multi-tenancy, schema design, REST contracts, UI/UX, AI governance, roadmap, and testing strategy.
- **Backend (`NestJS 11 + Prisma 7`):** Implemented dual-mode PostgreSQL (`@electric-sql/pglite` local / `@prisma/adapter-pg` prod), SQL migrations with partial indexes and CHECK constraints, JWT + rotating refresh session family replay protection, 5-role RBAC, Leads/Companies/Contacts/Deals/Pipelines/Tasks/Activities CRUD, atomic Lead Conversion, Email Templates & Human Approval Studio, `@google/genai` + `AiSandboxEngine` FinOps gateway, CSV Import/Export, Analytics, and Billing.
- **Frontend (`Next.js 16`):** Built *Precision Slate & Cobalt Revenue Desk* UI across Login, Register, Overview Dashboard, Leads Directory, CSV Import Wizard, `@dnd-kit` Kanban Board + Deal Inspector Drawer, Contacts 360, Companies, Tasks, Email Studio, Analytics, and Settings (Billing, Team, Pipeline, AI FinOps).
- **Verification:** Passed backend typecheck, ESLint, Nest build, Jest unit & Supertest PGlite integration tests, Next.js production build, and Playwright Chromium E2E suite.
