# VeloceCRM — Project Overview

**Project Folder:** `D:\freelancer projects\01-ai-crm-platform`  
**Product Name:** **VeloceCRM** (AI-Powered CRM & Sales Management Platform)  
**Category:** Multi-Tenant B2B SaaS · Full-Stack TypeScript · Applied Generative AI  
**Target Release:** Production-Ready v1.0 Portfolio & Commercial SaaS Blueprint

---

## 1. Product Vision

**VeloceCRM** is a multi-tenant, AI-assisted Customer Relationship Management and revenue operations platform engineered for small businesses, freelance consultants, boutique agencies, and high-velocity SMB sales teams (2–50 seats).

Instead of burying sales representatives under cluttered enterprise configuration screens or manually written spreadsheet trackers, VeloceCRM unifies **lead capture, visual Kanban deal pipelines, automated follow-up task scheduling, communication history, subscription billing, and an embedded Gemini AI Sales Copilot** in one fast, keyboard-friendly workspace. Every AI recommendation—whether a 0–100 lead score, a pre-call customer briefing, or a personalized follow-up email—is strictly grounded in real CRM timeline records, validated via strict JSON schemas, tracked for token cost, and gated by human approval before any customer-facing message is sent.

---

## 2. Problem Statement

Small sales teams and independent service providers suffer from three compounding operational failures:

1. **Fragmented Customer Context:** Prospect emails, call notes, meeting follow-ups, and proposal values live across spreadsheets, inbox threads, and sticky notes. Before a discovery call, reps waste 15–20 minutes reconstructing what happened previously.
2. **Poor Lead Prioritization:** Without objective scoring, teams spend equal time chasing stale, unqualified inquiries and high-intent prospects—leading to slow response times and lost revenue.
3. **Inconsistent Follow-Up Discipline:** Over 60% of B2B deals stall not from rejection, but from missed follow-ups. Writing personalized outreach after every call creates friction, while generic blast templates destroy conversion rates.
4. **Prohibitive Enterprise CRM Bloat:** Legacy platforms (Salesforce, HubSpot Enterprise) force SMBs into steep per-seat pricing, complex admin setup, and opaque AI add-on fees.

VeloceCRM solves these problems by coupling a **clean multi-tenant sales core** with **transparent, cost-metered, human-approved AI workflows** at an accessible SMB price point.

---

## 3. Target Audience & Personas

| Persona | Role in VeloceCRM | Primary Pain Points | Key Jobs-to-be-Done |
| :--- | :--- | :--- | :--- |
| **Agency Founder / Sales VP** | `OWNER` / `ADMIN` | No visibility into team pipeline health, uncontrolled AI spend, messy onboarding | Configure pipeline stages, manage team RBAC seats, import legacy CSV leads, control plan limits & AI token budgets |
| **Sales Manager** | `MANAGER` | Unpredictable monthly forecasts, reps forgetting follow-ups, uneven win rates | Monitor stage conversion funnels, inspect rep activity velocity, standardize shared email templates, review stalled deals |
| **Account Executive / Freelancer** | `REP` | Slow manual CRM data entry, blank-page syndrome on follow-ups, too many cold leads | Qualify inbound leads via AI score, drag deals across Kanban stages, generate & approve follow-up drafts in 10 seconds, clear daily task queue |
| **Executive Stakeholder / Finance** | `VIEWER` | Needs forecast revenue numbers and pipeline snapshots without risking accidental edits | Inspect read-only revenue analytics, export CSV reports, review invoice/subscription status |

---

## 4. Core Business Use Cases

1. **Multi-Tenant Team Onboarding & Workspace Switching:** A consultant or company signs up, provisions an isolated organization workspace with default 6-stage sales pipeline (`Lead In`, `Qualified`, `Discovery`, `Proposal Sent`, `Negotiation`, `Closed Won / Closed Lost`), and invites team members with scoped RBAC permissions.
2. **CSV Lead Migration & Enrichment:** An admin uploads a 2,500-row CSV export from HubSpot/Pipedrive, maps columns (`email`, `company`, `estimated_value`, `source`) via an interactive wizard, validates duplicates in a background job, and auto-queues AI lead scoring.
3. **AI-Prioritized Lead Triage & Conversion:** A rep opens the Leads table sorted by `aiScore` (`HOT` 75–100, `WARM` 40–74, `COLD` 0–39), inspects the evidence-backed rationale (`"Responded within 2h + $25k budget + VP title"`), and converts the qualified lead into a linked `Company`, `Contact`, and `Deal` in one atomic transaction.
4. **Visual Kanban Deal Execution:** Reps drag deal cards across stages with optimistic UI updates, automated weighted pipeline recalculation (`amount * stage.winProbability`), overdue-task badges, and a slide-over Deal Inspector showing full chronological `Activity` history.
5. **Pre-Call AI Customer Briefing & Follow-Up Studio:** Before a call, a rep triggers **Generate Customer Summary** to distill 20+ notes, emails, and tasks into a structured brief (Key Pain Points, Stakeholders, Risks, Next Step). Afterward, the rep selects tone (`Concise`, `Consultative`, `Persuasive`) and generates an **AI Follow-Up Draft**—editing it if needed and clicking **Approve & Send** (explicit human-in-the-loop gate).
6. **Quota-Governed Subscription & AI Cost Transparency:** Admins track active seats, stored leads, and monthly Gemini token consumption against plan caps (`FREE`, `PRO`, `TEAM`), upgrading plans or reviewing itemized `AiExecutionLog` spend in real time.

---

## 5. Unique Selling Propositions (USPs)

- **Evidence-Grounded & Schema-Validated AI:** Every Gemini API response is constrained by strict JSON Schema + server-side Zod validation, citing actual `activityId` / record fields rather than hallucinating facts.
- **Human-in-the-Loop Safeguards:** AI never autonomously emails a prospect or alters deal revenue without explicit user confirmation (`EmailDraft.status` transitions `DRAFT -> APPROVED -> SENT`).
- **Full AI FinOps & Prompt Versioning:** Every AI call logs `promptKey`, `promptVersion`, `modelName`, `inputTokens`, `outputTokens`, `estimatedCostUsdMicros`, and `latencyMs` per tenant, preventing runaway bills.
- **Zero-Friction Local & Cloud Execution Parity:** Runs locally on Node 26 using embedded PostgreSQL (`@electric-sql/pglite` + Prisma 7), in-process queue/cache adapters, and deterministic AI/Billing sandboxes—while scaling seamlessly to managed PostgreSQL, Redis/BullMQ, live Gemini 4 API, Resend, and Stripe in production.

---

## 6. Competitive Positioning

| Competitor | Strengths | Weaknesses Addressed by VeloceCRM |
| :--- | :--- | :--- |
| **HubSpot CRM** | Broad marketing suite, polished UI | Steep jump from Free to Pro ($90+/seat/mo), AI features locked behind high tiers, bloated menus for small sales teams |
| **Pipedrive** | Strong Kanban deal pipeline | Basic native AI drafting/summarization, limited multi-org workspace ergonomics, expensive add-ons for reporting/automation |
| **Attio / Folk** | Modern data flexibility | Steeper schema setup curve; lacks built-in metered FinOps AI ledger and turnkey SMB follow-up approval studio |
| **VeloceCRM (Ours)** | Opinionated fast Kanban + grounded Gemini Copilot + human-approved follow-ups + built-in token/cost & billing controls | Focused scope (excludes full email marketing automation, telephony dialer, and custom no-code workflow builder in v1.0) |

---

## 7. Technology Stack Alignment

| Layer | Production Technology | Local Development / Sandbox Parity |
| :--- | :--- | :--- |
| **Frontend** | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, shadcn/ui, Recharts, `@dnd-kit/core` | Identical Next.js 16 App Router dev/prod build |
| **Backend API** | NestJS 11 (TypeScript), Zod validation pipes, Pino structured JSON logger, Helmet, `@nestjs/throttler` | Identical NestJS server on `http://localhost:4000` |
| **Database & ORM** | PostgreSQL 16 + Prisma ORM 7 (`@prisma/adapter-pg`) | Embedded PostgreSQL via `@electric-sql/pglite` + `pglite-prisma-adapter` (zero external daemon) |
| **Queue & Cache** | Redis 7 + BullMQ (CSV import, reminders, batch AI scoring) | In-process `LocalQueueService` + TTL memory cache fallback when `REDIS_URL` is omitted |
| **AI Engine** | `@google/genai` (`gemini-4-hydrogen`, `gemini-3.5-flash-lite`) with JSON schema & prompt versioning | Deterministic heuristic/template sandbox engine when `GEMINI_API_KEY` is omitted |
| **Auth & Security** | JWT (short-lived access + rotating HTTP-only refresh tokens), `bcryptjs` (pure JS), tenant-scoped RBAC | Identical auth & RBAC pipeline (pure JS hashing avoids Windows C++ build tool errors) |
| **Billing & Email** | Stripe Checkout/Webhooks (`stripe`) + Resend transactional email (`resend`) | Simulated checkout/invoice webhook triggers + persistent local `EmailOutbox` preview |
| **Deployment** | Vercel (Next.js) + Render / AWS ECS (NestJS API + Workers) + Managed PostgreSQL & Redis | Single-command local dev & Playwright E2E verification |

---

## 8. MVP Scope vs. Future Enhancements

### MVP (v1.0 — Included in Current Build Blueprint)
- Multi-tenant organization management, JWT auth, refresh rotation, and 5-role RBAC (`OWNER`, `ADMIN`, `MANAGER`, `REP`, `VIEWER`).
- Full CRUD for `Company`, `Lead`, `Contact`, `Deal`, `Task`, `Activity`, and `EmailTemplate`.
- Interactive drag-and-drop Kanban Pipeline Board with customizable stages and weighted forecasting.
- CSV Import Wizard (mapping, validation, async job progress) & filtered CSV Export.
- AI Lead Scoring (`0–100` + rationale), AI Customer Summary, and AI Follow-Up Email Drafts with mandatory human approval.
- Prompt versioning, token/cost telemetry dashboard, and per-plan AI quota enforcement.
- Sales Analytics dashboard (Recharts funnel, monthly revenue trend, rep leaderboard, source attribution).
- Subscription & Billing management (`FREE`, `PRO`, `TEAM` tiers, usage meters, invoice history).

### Future Enhancements (v1.1+ — Out of MVP Scope)
- Bidirectional Gmail / Microsoft 365 IMAP/OAuth inbox sync.
- Native VoIP browser dialer & call recording transcription (`gemini-3.5-transcribe`).
- Custom dynamic object builder and visual workflow automation DAG (covered separately by companion FlowForge AI platform).
- Public REST webhooks & Zapier/n8n native connector app.
