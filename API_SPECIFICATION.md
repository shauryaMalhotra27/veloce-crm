# VeloceCRM — API Specification

**Base URL (Local):** `http://localhost:4000/api/v1`  
**Base URL (Production):** `https://api.velocecrm.com/api/v1`  
**OpenAPI Docs:** `GET /api/docs` (Swagger UI generated from Zod/NestJS schemas)  
**Versioning Strategy:** URI path versioning (`/api/v1/...`)

---

## 1. API Design Conventions

### 1.1 Standard Response Envelope
- **Single Resource / Mutation:**
```json
{
  "data": { "id": "lead_01j...", "firstName": "Maya" },
  "meta": { "requestId": "req_9a82f1b4" }
}
```
- **Paginated Collection (Cursor + Offset Metadata):**
```json
{
  "data": [ /* array of items */ ],
  "meta": {
    "requestId": "req_9a82f1b4",
    "pagination": {
      "page": 1,
      "limit": 25,
      "total": 142,
      "totalPages": 6,
      "nextCursor": "eyJjcmVhdGVkQXQiOiIyMDI2LTExLTIwVDEwOjAwOjAwWiIsImlkIjoiLi4uIn0"
    }
  }
}
```

### 1.2 Standard Error Envelope
Every `4xx`/`5xx` response returns a consistent structure (never raw stack traces):
```json
{
  "error": {
    "code": "AI_QUOTA_EXCEEDED",
    "message": "Monthly AI token limit (50,000) reached on the Free plan. Upgrade to Pro or wait until 2026-12-01.",
    "details": [
      { "field": "aiTokensUsedThisPeriod", "issue": "50120 >= 50000" }
    ],
    "requestId": "req_7c41d0e2"
  }
}
```

### 1.3 Status Codes & Security Headers
- `200 OK`, `201 Created`, `202 Accepted` (async jobs), `204 No Content`
- `400 Bad Request` (malformed JSON / invalid query filter), `401 Unauthorized`, `403 Forbidden` (RBAC), `404 Not Found` (includes cross-tenant lookups), `409 Conflict` (duplicate email / stale optimistic version), `422 Unprocessable Entity` (semantic Zod error), `429 Too Many Requests` (rate limit), `402 Payment Required` (plan/quota cap).
- **Required Headers:** `Authorization: Bearer <accessToken>` on all protected routes; optional `Idempotency-Key: <uuid>` on `POST /leads/:id/convert`, `POST /emails/drafts/:id/send`, and `POST /billing/checkout`.

---

## 2. Endpoint Inventory

### 2.1 Health & System
| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Returns DB (`pglite`/`postgres`), Queue (`bullmq`/`in-process`), AI mode (`live`/`sandbox`) health |

### 2.2 Authentication & Multi-Tenancy
| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/register` | Public | Create user, organization, default pipeline & Free subscription |
| `POST` | `/auth/login` | Public | Verify password, issue JWT + `HttpOnly` refresh cookie |
| `POST` | `/auth/refresh` | Cookie | Rotate refresh token & issue new access token |
| `POST` | `/auth/logout` | Auth | Revoke current `RefreshSession` family & clear cookie |
| `POST` | `/auth/switch-org` | Auth | Switch active tenant context (`organizationId`) |
| `GET` | `/auth/me` | Auth | Current user, active org, role permissions, plan limits |

### 2.3 Organization & Team Management
| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/org` | All | Current organization settings & usage stats |
| `PATCH` | `/org` | `OWNER`, `ADMIN` | Update org name, currency, timezone, billingEmail |
| `GET` | `/org/members` | All | List active and invited members |
| `POST` | `/org/members/invite` | `OWNER`, `ADMIN` | Invite team member (enforces plan `seatLimit`) |
| `PATCH` | `/org/members/:memberId` | `OWNER`, `ADMIN` | Update member RBAC role |
| `DELETE` | `/org/members/:memberId` | `OWNER`, `ADMIN` | Remove member (cannot remove sole `OWNER`) |
| `GET` | `/org/audit-logs` | `OWNER`, `ADMIN` | Paginated security & admin audit trail |

### 2.4 Leads, Contacts & Companies
| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/leads` | All | List/search/filter leads (`status`, `aiScoreTier`, `source`, `ownerId`, `sort=-aiScore`) |
| `POST` | `/leads` | `OWNER`..`REP` | Create lead (enforces `leadLimit` & duplicate email check) |
| `GET` | `/leads/:id` | All | Get lead detail + activities + tasks + AI rationale |
| `PATCH` | `/leads/:id` | `OWNER`..`REP` | Update lead attributes |
| `DELETE` | `/leads/:id` | `OWNER`..`REP`* | Soft-delete lead (`REP` limited to owned records) |
| `POST` | `/leads/:id/convert` | `OWNER`..`REP` | Atomic conversion to Company + Contact + optional Deal |
| `GET` | `/contacts` | All | List/filter contacts |
| `POST` | `/contacts` | `OWNER`..`REP` | Create contact |
| `GET` | `/contacts/:id` | All | Contact 360° profile + timeline + linked deals |
| `PATCH` | `/contacts/:id` | `OWNER`..`REP` | Update contact |
| `DELETE` | `/contacts/:id` | `OWNER`..`REP`* | Soft-delete contact |
| `GET` | `/companies` | All | List companies with aggregated open/won deal value |
| `POST` | `/companies` | `OWNER`..`REP` | Create company |
| `GET` | `/companies/:id` | All | Company detail + contacts + deals |
| `PATCH` | `/companies/:id` | `OWNER`..`REP` | Update company |

### 2.5 Pipelines & Deals (Kanban)
| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/pipelines` | All | List pipelines with ordered stages |
| `PATCH` | `/pipelines/:id/stages` | `OWNER`, `ADMIN` | Reorder, rename, recolor, or adjust stage win probabilities |
| `GET` | `/deals` | All | List/filter deals (`pipelineId`, `stageId`, `status`, `ownerId`, `minAmountCents`) |
| `GET` | `/deals/board` | All | Optimized Kanban columns payload with stage totals & weighted forecast |
| `POST` | `/deals` | `OWNER`..`REP` | Create deal |
| `GET` | `/deals/:id` | All | Deal detail + timeline + tasks + email drafts |
| `PATCH` | `/deals/:id` | `OWNER`..`REP` | Update deal fields |
| `PATCH` | `/deals/:id/stage` | `OWNER`..`REP` | Move deal to target `stageId` & `positionInStage`; requires `lostReason` if lost stage |
| `DELETE` | `/deals/:id` | `OWNER`..`REP`* | Soft-delete deal |

### 2.6 Tasks & Activities
| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/tasks` | All | Filter by `bucket=overdue\|today\|upcoming\|completed`, `assigneeId`, `priority` |
| `POST` | `/tasks` | `OWNER`..`REP` | Create polymorphic follow-up task with optional reminder timestamp |
| `PATCH` | `/tasks/:id` | `OWNER`..`REP` | Update or mark `COMPLETED` (automatically creates `TASK_COMPLETED` activity) |
| `DELETE` | `/tasks/:id` | `OWNER`..`REP`* | Delete task |
| `GET` | `/activities` | All | Fetch timeline for `leadId`, `contactId`, or `dealId` |
| `POST` | `/activities` | `OWNER`..`REP` | Log manual `NOTE` or `CALL_LOGGED` event |

### 2.7 Email Templates & Human-Approved Email Studio
| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/emails/templates` | All | List org templates |
| `POST` | `/emails/templates` | `OWNER`..`REP` | Create template with `{{variable}}` extraction |
| `PATCH` | `/emails/templates/:id` | `OWNER`..`REP` | Update template |
| `GET` | `/emails/drafts` | All | List drafts/sent history (`status=DRAFT\|SENT`) |
| `POST` | `/emails/drafts` | `OWNER`..`REP` | Create manual or template-rendered draft |
| `PATCH` | `/emails/drafts/:id` | `OWNER`..`REP` | Edit draft before approval |
| `POST` | `/emails/drafts/:id/send` | `OWNER`..`REP` | **Explicit human approval & send** via Resend / Sandbox Outbox |

### 2.8 AI Sales Copilot & FinOps Telemetry
| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/ai/leads/:id/score` | `OWNER`..`REP` | Score lead (`0–100`), persist rationale, log tokens/cost |
| `POST` | `/ai/leads/batch-score` | `OWNER`..`MANAGER` | Enqueue async scoring for up to 50 unscored leads (`202 Accepted`) |
| `POST` | `/ai/deals/:id/summary` | `OWNER`..`REP` | Generate grounded Deal/Customer Executive Summary & Next Best Action |
| `POST` | `/ai/contacts/:id/summary` | `OWNER`..`REP` | Generate grounded Contact 360 Summary |
| `POST` | `/ai/email-drafts/generate` | `OWNER`..`REP` | Generate grounded follow-up `EmailDraft(status='DRAFT')` |
| `GET` | `/ai/usage` | All | Monthly token quota bar, cost breakdown by feature & model, paginated `AiExecutionLog` |

### 2.9 CSV Import / Export, Analytics & Billing
| Method | Endpoint | Roles | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/imports/csv/preview` | `OWNER`..`MANAGER` | Upload CSV, return headers + first 5 sample rows + suggested mapping |
| `POST` | `/imports/csv/execute` | `OWNER`..`MANAGER` | Enqueue background `ImportJob` (`202 Accepted`) |
| `GET` | `/imports/:jobId` | `OWNER`..`MANAGER` | Poll job counts & error rows |
| `GET` | `/exports/:entity` | All | Stream RFC 4180 CSV (`leads`, `contacts`, `deals`) with formula sanitization |
| `GET` | `/analytics/overview` | All | KPIs, monthly won vs pipeline revenue, stage conversion funnel, source breakdown, rep leaderboard |
| `GET` | `/billing/subscription` | `OWNER`, `ADMIN` | Current plan, seats/leads/AI quota usage, recent `BillingInvoice` rows |
| `POST` | `/billing/checkout` | `OWNER`, `ADMIN` | Create Stripe Checkout session (or sandbox plan upgrade in dev mode) |
| `POST` | `/billing/webhook` | Stripe Sig | Verify `stripe-signature` & sync subscription/invoice state |

---

## 3. Concrete Request & Response Examples

### 3.1 Score Lead with AI Copilot (`POST /api/v1/ai/leads/:id/score`)
**Request:**
```json
{
  "forceRefresh": true
}
```
**Response (`200 OK`):**
```json
{
  "data": {
    "leadId": "6f8a2d10-4b31-4c28-9214-8b1b77c90e12",
    "aiScore": 86,
    "aiScoreTier": "HOT",
    "rationale": {
      "positiveSignals": [
        "Decision-maker title (VP of Operations) at 120-person logistics firm",
        "High estimated deal value ($48,000) aligns with Pro/Enterprise fit",
        "Logged discovery call request within 24 hours of inbound inquiry"
      ],
      "riskFactors": [
        "No target go-live date confirmed yet"
      ],
      "recommendedNextStep": "Schedule 30-minute technical scoping call and share logistics ROI case study.",
      "confidence": "HIGH",
      "evidenceRefs": ["field:jobTitle", "field:estimatedValueCents", "activity:9a12c300-1122-4a9b-8821-0192837465af"]
    },
    "telemetry": {
      "promptVersion": "crm.lead_score@v1.2.0",
      "modelName": "gemini-3.5-flash-lite",
      "providerMode": "LIVE_GEMINI",
      "inputTokens": 412,
      "outputTokens": 168,
      "estimatedCostUsdMicros": 108,
      "latencyMs": 740
    }
  },
  "meta": { "requestId": "req_01jfa99k2" }
}
```

### 3.2 Atomic Lead Conversion (`POST /api/v1/leads/:id/convert`)
**Request:**
```json
{
  "createDeal": true,
  "dealTitle": "Kestrel Logistics — Fleet CRM Rollout",
  "dealAmountCents": 4800000,
  "pipelineId": "91a8c000-0001-4000-8000-000000000001",
  "stageId": "91a8c000-0001-4000-8000-000000000002",
  "expectedCloseDate": "2026-12-20"
}
```
**Response (`201 Created`):**
```json
{
  "data": {
    "leadId": "6f8a2d10-4b31-4c28-9214-8b1b77c90e12",
    "leadStatus": "CONVERTED",
    "company": { "id": "comp_01j...", "name": "Kestrel Logistics" },
    "contact": { "id": "cont_01j...", "email": "s.patel@kestrellogistics.io" },
    "deal": { "id": "deal_01j...", "title": "Kestrel Logistics — Fleet CRM Rollout", "amountCents": 4800000 }
  },
  "meta": { "requestId": "req_01jfabb10" }
}
```

### 3.3 Kanban Stage Transition Validation Failure (`PATCH /api/v1/deals/:id/stage`)
**Request (moving to Closed Lost without reason):**
```json
{
  "stageId": "91a8c000-0001-4000-8000-000000000007",
  "positionInStage": 0
}
```
**Response (`422 Unprocessable Entity`):**
```json
{
  "error": {
    "code": "LOST_REASON_REQUIRED",
    "message": "A lostReason is required when moving a deal to a Closed Lost stage.",
    "details": [
      { "field": "lostReason", "issue": "Required for Closed Lost stage transitions" }
    ],
    "requestId": "req_01jfac419"
  }
}
```

### 3.4 Human-Approved Follow-Up Email Send (`POST /api/v1/emails/drafts/:id/send`)
**Request:**
```json
{
  "subject": "Next steps for Kestrel Logistics Fleet CRM rollout",
  "bodyText": "Hi Siddharth,\n\nGreat speaking earlier about streamlining dispatch leads across your 14 regional hubs. I attached the 30-day rollout checklist we discussed...\n\nBest,\nAlex Mercer"
}
```
**Response (`200 OK`):**
```json
{
  "data": {
    "draftId": "edraft_01j...",
    "status": "SENT",
    "approvedById": "user_01j...",
    "approvedAt": "2026-11-27T11:15:40.212Z",
    "sentAt": "2026-11-27T11:15:40.688Z",
    "providerMessageId": "sandbox_msg_8831a02c",
    "activityId": "act_01j..."
  },
  "meta": { "requestId": "req_01jfad008" }
}
```
