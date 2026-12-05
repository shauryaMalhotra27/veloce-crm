# VeloceCRM — Functional & Non-Functional Requirements

**Product:** VeloceCRM (AI-Powered CRM & Sales Management Platform)  
**Document Version:** 1.0  

---

## 1. Functional Requirements Inventory

### FR-1: Authentication, Sessions & Multi-Tenant Organization Management
| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-1.1** | User Registration & Workspace Provisioning | Must | New user registers with `fullName`, `email`, `password`, and `organizationName`. Creates `User`, `Organization` (default `FREE` plan), `Membership(OWNER)`, default 6-stage `Pipeline`, and `Subscription` in one atomic transaction. |
| **FR-1.2** | Secure Login & Rotating Refresh Tokens | Must | `POST /auth/login` verifies credentials (`bcryptjs`), returns 15m JWT access token and sets `HttpOnly; SameSite=Lax` 7-day refresh cookie backed by `RefreshSession` hash in DB. Reuse of a revoked refresh token revokes the entire session family. |
| **FR-1.3** | Multi-Organization Switching | Must | Users belonging to multiple `Organization` memberships can list orgs and call `POST /auth/switch-org` to obtain a fresh access token scoped to the target `organizationId`. |
| **FR-1.4** | Member Invitations & Role Management | Must | `OWNER` and `ADMIN` can invite users by email with assigned role (`ADMIN`, `MANAGER`, `REP`, `VIEWER`), update roles, or deactivate memberships. Seat limits per subscription plan are enforced before creating invites. |
| **FR-1.5** | Password Reset Flow | Should | Single-use hashed reset token valid for 30 minutes, non-enumerating response (`202 Accepted` regardless of email existence), invalidates existing `RefreshSession` rows upon password update. |

### FR-2: Role-Based Access Control (RBAC) Matrix

Every authenticated request validates both the user's `Membership.role` within `req.auth.organizationId` and record-level ownership where applicable. Cross-organization IDs always return `404 Not Found` (preventing tenant enumeration).

| Capability / Resource | `OWNER` | `ADMIN` | `MANAGER` | `REP` | `VIEWER` |
| :--- | :---: | :---: | :---: | :---: | :---: |
| View Dashboard & Pipeline Analytics | Yes | Yes | Yes | Yes (All/Own) | Yes (Read-Only) |
| Manage Org Settings & Pipeline Stages | Yes | Yes | No | No | No |
| Manage Team Members & Roles | Yes | Yes (non-Owner) | No | No | No |
| Manage Subscription & Billing | Yes | Yes | No | No | No |
| Create / Edit Leads, Contacts, Companies | Yes | Yes | Yes | Yes | No |
| Delete Leads / Contacts / Companies / Deals | Yes | Yes | Yes | Own Only | No |
| Reassign Lead / Deal Owner | Yes | Yes | Yes | No | No |
| Move Deals Across Kanban Stages | Yes | Yes | Yes | Yes (Own/Team) | No |
| Execute CSV Import / Bulk Actions | Yes | Yes | Yes | No | No |
| Export CSV Reports | Yes | Yes | Yes | Yes | Yes |
| Trigger AI Scoring / Summary / Email Draft | Yes | Yes | Yes | Yes | No |
| Approve & Send Email Draft | Yes | Yes | Yes | Own Drafts | No |
| View AI Token Usage & Cost Logs | Yes | Yes | Yes | Own Usage Only | No |

### FR-3: Lead, Contact & Company Management
| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-3.1** | Lead CRUD, Filtering & Search | Must | Create, view, update, soft-delete (`deletedAt`) leads with pagination, filtering by `status`, `aiScoreTier`, `source`, `ownerId`, and full-text search across name/email/company. |
| **FR-3.2** | Atomic Lead Conversion | Must | `POST /leads/:id/convert` transitions `Lead.status = CONVERTED`, creates or links `Company` + `Contact`, optionally creates an initial `Deal` in stage 1/2, copies historical `Activity` & `Task` links, and logs a `LEAD_CONVERTED` activity inside a single Prisma transaction. |
| **FR-3.3** | Contact & Company 360° Directory | Must | Companies maintain domain, industry, size band, annual revenue, and linked contacts/deals rollup (`openPipelineValueCents`, `wonRevenueCents`). Contacts store lifecycle stage and communication history. |
| **FR-3.4** | Deduplication Guard | Should | Creating a lead or contact checks case-insensitive `(organizationId, email)` uniqueness and warns/prevents duplicate records unless `allowDuplicate` or merge mode is chosen in CSV import. |

### FR-4: Sales Pipeline & Kanban Deal Board
| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-4.1** | Configurable Pipeline & Stages | Must | Each org starts with a default pipeline (`Lead In` 10%, `Qualified` 25%, `Discovery` 40%, `Proposal Sent` 65%, `Negotiation` 85%, `Closed Won` 100%, `Closed Lost` 0%). Admins can rename, reorder, recolor, and set win probabilities. |
| **FR-4.2** | Drag-and-Drop Kanban Stage Moves | Must | Dragging a deal updates `stageId`, `positionInStage`, `probability`, `status` (`OPEN`/`WON`/`LOST`), `actualCloseDate` (when won/lost), and appends a `STAGE_CHANGED` `Activity` row. Supports keyboard movement (accessible stage selector dropdown). |
| **FR-4.3** | Stage Value & Weighted Forecast Aggregation | Must | Each column header dynamically computes `dealCount`, `totalAmountCents`, and `weightedAmountCents` (`SUM(amountCents * probability / 100)`). |
| **FR-4.4** | Deal Loss Reason Capture | Must | Moving a deal to a `Closed Lost` stage prompts for a structured `lostReason` (e.g., `Budget`, `Competitor`, `Timing`, `No Response`). |

### FR-5: Tasks, Reminders & Communication History
| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-5.1** | Polymorphic Follow-Up Tasks | Must | Tasks (`CALL`, `EMAIL`, `MEETING`, `FOLLOW_UP`, `DEMO`) link to any combination of `leadId`, `contactId`, and/or `dealId`, with `priority`, `dueAt`, `reminderAt`, and `status`. |
| **FR-5.2** | Overdue & Today Action Queue | Must | Dedicated Tasks view and Dashboard widget highlight overdue items (`dueAt < NOW() AND status IN ('TODO','IN_PROGRESS')`) and due-today tasks. Completing a task records `completedAt` and appends a `TASK_COMPLETED` activity. |
| **FR-5.3** | Background Reminder Sweep | Should | Scheduled worker checks `reminderAt <= NOW() AND reminderSentAt IS NULL` every 5 minutes, dispatches in-app notification / reminder log, and sets `reminderSentAt` idempotently. |
| **FR-5.4** | Unified Activity Timeline | Must | Chronological feed on every Lead, Contact, and Deal combining manual `NOTE`/`CALL_LOGGED` entries, `EMAIL_SENT`, `STAGE_CHANGED`, `TASK_COMPLETED`, and `AI_SCORED` events. |

### FR-6: Email Templates & Human-Approved Follow-Up Studio
| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-6.1** | Reusable Variable Templates | Must | Create/edit/share templates supporting `{{first_name}}`, `{{company_name}}`, `{{deal_title}}`, `{{deal_amount}}`, `{{sender_name}}` variable interpolation with live preview. |
| **FR-6.2** | Draft Lifecycle & Human Approval Gate | Must | All manually composed or AI-generated emails begin as `EmailDraft(status='DRAFT')`. Sending requires explicit user confirmation (`POST /emails/drafts/:id/send`) which transitions `DRAFT -> APPROVED -> SENT`, dispatches via configured email provider (Resend / sandbox outbox), updates `Contact.lastContactedAt`, and creates an `EMAIL_SENT` `Activity`. |

### FR-7: AI Sales Copilot (Gemini API + Guardrails)
| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-7.1** | AI Lead Scoring | Must | `POST /ai/leads/:id/score` evaluates lead profile, company attributes, estimated value, and recent activities to output `{ score: 0..100, tier: HOT|WARM|COLD, positiveSignals[], riskFactors[], recommendedNextStep, evidenceRefs[] }`. Validated against Zod before persisting to `Lead`. |
| **FR-7.2** | AI Customer & Deal Summary | Must | `POST /ai/deals/:id/summary` (and `/ai/contacts/:id/summary`) synthesizes timeline notes, emails, and tasks into `{ executiveSummary, buyerPainPoints[], keyStakeholders[], dealRisks[], nextBestAction, confidence, evidenceActivityIds[] }`. |
| **FR-7.3** | AI Personalized Follow-Up Drafting | Must | `POST /ai/email-drafts/generate` generates a tailored subject and body grounded in recent interactions, user-selected `tone` (`FORMAL`, `FRIENDLY`, `CONCISE`, `PERSUASIVE`), and optional `goalInstruction`. Saves as `EmailDraft(status='DRAFT', generatedByAi=true)`. Never auto-sends. |
| **FR-7.4** | Prompt Versioning & FinOps Metering | Must | Every call references an immutable `promptKey` + `promptVersion`, persists token counts and USD micro-cost to `AiExecutionLog`, increments `Organization.aiTokensUsedThisPeriod`, and rejects requests with `402/429` if monthly org token quota is exceeded. |
| **FR-7.5** | Hallucination Handling & Sandbox Mode | Must | Validator checks that `evidenceActivityIds` returned by AI actually belong to the entity's input context; strips invalid IDs and downgrades `confidence` to `LOW` with warning banner if insufficient timeline data exists. Falls back to deterministic rule-based sandbox output when `GEMINI_API_KEY` is absent. |

### FR-8: CSV Import / Export & Analytics
| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-8.1** | Asynchronous CSV Import Pipeline | Must | Upload `.csv` (<= 10 MB, <= 10,000 rows), preview headers, map columns to CRM fields, choose duplicate handling (`SKIP`, `UPDATE`), queue background `ImportJob`, and poll job progress with downloadable row-level error report (`rowNumber`, `field`, `reason`). |
| **FR-8.2** | Filtered CSV Export | Must | Export filtered Leads, Contacts, or Deals as RFC 4180 CSV with formula-injection neutralization (prefixing cells starting with `=`, `+`, `-`, `@` with `'`). |
| **FR-8.3** | Revenue & Activity Analytics | Must | Dashboard endpoints return pipeline conversion funnel, won revenue over 6/12 months, lead source ROI, rep leaderboard (`wonDeals`, `wonValue`, `activitiesLogged`), and AI ROI/token spend metrics filtered by date range (`7d`, `30d`, `90d`, `12m`). |

### FR-9: Subscription & Billing Management
| ID | Requirement | Priority | Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **FR-9.1** | Tiered Plan Entitlements | Must | Three plans: **Free** (2 seats, 500 leads, 50K AI tokens/mo), **Pro** ($29/mo, 10 seats, 10,000 leads, 1M AI tokens/mo), **Team** ($79/mo, 50 seats, 100,000 leads, 5M AI tokens/mo). |
| **FR-9.2** | Checkout, Webhook Sync & Usage Meters | Must | `POST /billing/checkout` creates a Stripe Checkout session (or sandbox instant-upgrade simulator when `STRIPE_SECRET_KEY` is absent). `POST /billing/webhook` verifies Stripe HMAC signatures and updates `Subscription` + `BillingInvoice` idempotently. |

---

## 2. Non-Functional Requirements

| Category | Target / Standard | Enforcement Mechanism |
| :--- | :--- | :--- |
| **API Latency** | p95 < 150 ms for CRUD/Kanban endpoints; p95 < 3.5 s for live AI generation (streaming/async status feedback) | Prisma selective field projection, composite `(organizationId, ...)` indexes, Redis/in-memory dashboard cache |
| **Multi-Tenant Isolation** | Zero cross-tenant read/write leakage (0% IDOR tolerance) | Mandatory `TenantContext` derived strictly from signed JWT + `Membership` check; every repository query filters by `organizationId` |
| **Security & Validation** | OWASP Top 10 compliance; strict schema validation | Zod pipes on all inputs (`body`, `query`, `params`), Helmet CSP/HSTS headers, per-IP/per-org rate limits (`100 req/min` standard, `10 req/min` auth, `20 req/min` AI) |
| **Accessibility** | WCAG 2.1 Level AA | Keyboard-operable Kanban stage selector, 4.5:1 contrast, visible `:focus-visible` rings, `aria-live` status toasts |
| **Observability** | 100% request traceability | Pino JSON logs with `requestId`, `organizationId`, `userId`, `latencyMs`; `/api/v1/health` readiness & liveness checks |
| **Reliability & Resilience** | Zero lost writes on transient AI/email provider outage | `Idempotency-Key` support on checkout/conversion/send endpoints; graceful fallback to `VALIDATION_ERROR` / retryable queue jobs |
| **Portability** | Seamless local run without Docker/Postgres/Redis | Embedded `@electric-sql/pglite`, in-process queue/cache fallback, pure JS `bcryptjs`, sandbox AI/Stripe/Resend adapters |

---

## 3. Core Workflow Diagrams

### 3.1 Lead Capture -> AI Scoring -> Atomic Conversion -> Deal Execution
```mermaid
flowchart LR
    A["Inbound Lead (Manual / CSV Import)"] --> B["Queue AI Lead Scoring"]
    B --> C["Gemini 3.5 Flash-Lite / Sandbox Engine"]
    C --> D["Zod Schema Check + Evidence Validation"]
    D --> E["Persist aiScore + Log AiExecutionLog"]
    E --> F{"Rep Reviews Lead"}
    F -- "Score >= 60 or Qualified" --> G["Convert Lead (Atomic Prisma Tx)"]
    F -- "Needs Nurture" --> H["Assign Follow-Up Task + Draft Email"]
    G --> I["Create/Link Company + Contact + Deal"]
    I --> J["Kanban Pipeline Execution & Stage Moves"]
```

### 3.2 AI Follow-Up Email Generation with Mandatory Human Approval
```mermaid
sequenceDiagram
    actor Rep as Sales Rep
    participant UI as Next.js Studio
    participant API as NestJS AI & Email Module
    participant AI as Gemini 4 Hydrogen / Sandbox
    participant DB as PostgreSQL (Prisma 7)
    participant Mail as Resend / Sandbox Outbox

    Rep->>UI: Click "Draft AI Follow-up" (tone=Consultative)
    UI->>API: POST /api/v1/ai/email-drafts/generate
    API->>DB: Verify Org Quota + Fetch Deal/Contact/Last 10 Activities
    API->>AI: Prompt v1.3.0 with grounded context & JSON Schema
    AI-->>API: Structured JSON { subject, bodyText, evidenceActivityIds }
    API->>API: Validate Zod Schema & Verify evidenceActivityIds exist
    API->>DB: Save EmailDraft(status="DRAFT") + AiExecutionLog(tokens, cost)
    API-->>UI: 201 Created (Draft ready for human review)
    Rep->>UI: Edit greeting & click "Approve & Send"
    UI->>API: POST /api/v1/emails/drafts/:id/send
    API->>DB: Update status="APPROVED"
    API->>Mail: Dispatch email via Resend / Local Outbox
    Mail-->>API: providerMessageId
    API->>DB: Update status="SENT", Contact.lastContactedAt, insert Activity("EMAIL_SENT")
    API-->>UI: 200 OK (Sent confirmation toast)
```
