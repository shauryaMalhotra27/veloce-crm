# Implemented Features — VeloceCRM

## Authentication, Multi-Tenancy & RBAC
- Account registration with atomic Workspace, Owner Membership, Subscription, and 7-stage Pipeline provisioning
- JWT access tokens (`15m`) + rotating `HttpOnly` refresh token sessions with family-based reuse/replay detection
- Multi-workspace switching (`POST /api/v1/auth/switch-org`)
- Team invitation, role management (`OWNER`, `ADMIN`, `MANAGER`, `REP`, `VIEWER`), seat-limit enforcement, and security audit logs

## Core CRM & Sales Pipeline
- **Leads Directory:** Search, status/tier filtering, deduplication guard, soft delete, and atomic **Lead Conversion** (`Lead -> Company + Contact + Deal + Timeline migration`)
- **Companies & Contacts:** 360-degree Contact profiles, deal value rollups (`openPipelineValueCents`, `wonRevenueCents`), lifecycle stages, and chronological activity timelines
- **Kanban Sales Pipeline:** Drag-and-drop (`@dnd-kit/core`) + keyboard-accessible stage selector, weighted forecast calculation, `Closed Won` / `Closed Lost` transitions with mandatory `lostReason`, and slide-over Deal Inspector
- **Follow-Up Tasks:** Overdue / Due Today / Upcoming / Completed queues, polymorphic links to leads/contacts/deals, automatic `TASK_COMPLETED` activity logging, and background reminder sweep job

## Email Studio & AI Sales Copilot
- Reusable email templates with `{{variable}}` extraction and XSS-safe HTML rendering
- Gemini AI (`@google/genai`) Lead Scoring (`0–100`, `HOT`/`WARM`/`COLD`, positive signals, risk factors), Deal & Contact Executive Summaries, and Follow-Up Email Drafting
- Deterministic `AiSandboxEngine` development mode when `GEMINI_API_KEY` is omitted
- Prompt versioning (`v1.x.0`), Zod output validation, timeline `evidenceActivityIds` grounding check, and `AiExecutionLog` token/micro-USD cost metering
- Mandatory human approval gate (`DRAFT -> APPROVED -> SENT`) before dispatching via Resend or local Sandbox Outbox

## CSV Import/Export, Analytics & Billing
- 3-step CSV Import Wizard with preview, column mapping, duplicate handling (`SKIP`/`UPDATE`), async `ImportJob` progress polling, and row-level error report
- Formula-injection-safe (`=`, `+`, `-`, `@` escaped) RFC 4180 CSV export for Leads, Contacts, and Deals
- Executive Revenue Analytics (`7d`, `30d`, `90d`, `12m`), stage conversion funnel, source ROI, and sales rep leaderboard
- Free / Pro / Team subscription plans with seat, lead, and monthly AI token quotas, Stripe Checkout/Webhook handler, and Sandbox instant plan switcher
