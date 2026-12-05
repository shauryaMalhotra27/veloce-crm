# VeloceCRM — Testing Strategy

**Testing Philosophy:** Risk-driven confidence across multi-tenant isolation, financial/pipeline calculations, AI structured-output guardrails, async background jobs, and real browser flows—never arbitrary vanity coverage metrics.

---

## 1. Test Pyramid & Tooling Matrix

| Layer | Scope & Focus | Tooling | Execution Environment |
| :--- | :--- | :--- | :--- |
| **Unit Tests** | Weighted forecast math, CSV formula sanitizer, RBAC permission matrix, Zod AI output validators, Prompt variable renderer, Sandbox AI deterministic engine | Jest / Vitest | Pure Node 26 (no DB, < 5s) |
| **Integration Tests** | Auth refresh rotation & replay detection, cross-tenant IDOR isolation, atomic Lead Conversion rollback, Kanban move + `lostReason` check, AI quota enforcement, CSV Import worker | Jest + Supertest + NestJS TestingModule | Embedded `@electric-sql/pglite` per test suite + `InProcessQueueAdapter` |
| **Contract & Schema Tests** | Verify OpenAPI/Zod DTO parity and Prisma schema constraints (`CHECK`, unique indexes) | Zod + `prisma validate` | Local & CI pre-merge |
| **End-to-End (E2E) Tests** | Critical user journeys in real Chromium across desktop (`1440x900`) and mobile (`390x844`) | Playwright (`chromium`) | Next.js + NestJS running against seeded PGlite |
| **Accessibility & Security Checks** | Keyboard navigation, contrast checks, rate limit headers, Helmet headers, `npm audit` | `@axe-core/playwright` + Supertest security specs | CI pre-merge |

---

## 2. Critical Test Scenarios & Concrete Assertions

### 2.1 Multi-Tenancy & Auth Security (Integration)
| Test ID | Scenario | Expected Assertion |
| :--- | :--- | :--- |
| `SEC-01` | Tenant A Rep calls `GET /api/v1/deals/:tenantBDealId` | Returns `404 Not Found` (never `200` or `403` that leaks existence) |
| `SEC-02` | `VIEWER` calls `POST /api/v1/leads` or `POST /api/v1/ai/leads/:id/score` | Returns `403 Forbidden` with `INSUFFICIENT_ROLE` |
| `SEC-03` | Replaying an already-rotated refresh token | Immediately revokes entire `familyId` in `refresh_sessions` and returns `401 Unauthorized` |
| `SEC-04` | Bursting `POST /api/v1/auth/login` > 10 times/min | Returns `429 Too Many Requests` with `Retry-After` header |
| `SEC-05` | Exporting CSV lead containing `=cmd\|'/C calc'!A0` in `companyName` | Exported cell is prefixed with `'` (`'=cmd...`) neutralizing Excel formula execution |

### 2.2 Core CRM & Pipeline Integrity (Unit + Integration)
| Test ID | Scenario | Expected Assertion |
| :--- | :--- | :--- |
| `CRM-01` | Weighted pipeline aggregation across 5 stages | Matches exact integer math `SUM(ROUND(amountCents * probability / 100))` |
| `CRM-02` | `POST /api/v1/leads/:id/convert` creates Company + Contact + Deal | All 3 entities + `LEAD_CONVERTED` activity persist; calling convert a second time returns `409 ALREADY_CONVERTED` |
| `CRM-03` | `PATCH /api/v1/deals/:id/stage` moving to `Closed Lost` with empty `lostReason` | Rejected with `422 LOST_REASON_REQUIRED`; deal remains in original stage |
| `CRM-04` | Completing an overdue Task via `PATCH /api/v1/tasks/:id` | Sets `completedAt`, decrements overdue count, inserts `TASK_COMPLETED` activity |
| `CRM-05` | Background reminder sweep runs twice inside same minute | Sets `reminderSentAt` on first run; second run skips row (idempotent) |

### 2.3 AI Sales Copilot Guardrails & FinOps (Unit + Integration)
| Test ID | Scenario | Expected Assertion |
| :--- | :--- | :--- |
| `AI-01` | Live Gemini mock returns valid JSON matching `LeadScoreSchema` | Persists `aiScore`, `aiScoreTier`, `aiScoreRationale`; logs `inputTokens`, `outputTokens`, `estimatedCostUsdMicros` in `ai_execution_logs` |
| `AI-02` | Gemini mock hallucinates an unknown `activityId` in `evidenceRefs` | Hallucinated ID is stripped by verifier; if zero valid IDs remain, response marks `confidence = "LOW"` |
| `AI-03` | Gemini mock returns invalid JSON / out-of-range score (`145`) | Zod validation fails; gateway retries once or falls back deterministically and records `status = VALIDATION_ERROR` or `FALLBACK` without crashing HTTP `200/500` improperly |
| `AI-04` | Org `aiTokensUsedThisPeriod` reaches `50,000` on `FREE` plan | Next AI call returns `402 AI_QUOTA_EXCEEDED`; does not invoke Gemini API |
| `AI-05` | `POST /api/v1/ai/email-drafts/generate` execution | Always persists `EmailDraft` with `status = "DRAFT"` and `sentAt = null`; never triggers mailer until explicit `POST /emails/drafts/:id/send` |

### 2.4 CSV Import & Billing (Integration)
| Test ID | Scenario | Expected Assertion |
| :--- | :--- | :--- |
| `IMP-01` | Upload CSV with 20 valid rows + 3 invalid emails + 2 duplicate emails (`mode=SKIP`) | Async `ImportJob` transitions `QUEUED -> PROCESSING -> COMPLETED`/`PARTIAL_FAILURE` with `createdRows=20`, `skippedRows=2`, `errorRows.length=3` |
| `BIL-01` | Simulated upgrade `FREE -> PRO` via billing checkout/webhook | Updates `Organization.planTier = "PRO"`, raises `aiMonthlyTokenLimit` to `1,000,000`, creates `PAID` `BillingInvoice` |

---

## 3. Playwright E2E Test Matrix

| Flow | Steps Verified | Viewport |
| :--- | :--- | :--- |
| **E2E-1: Auth & Dashboard** | Login with seeded Owner -> verify KPI numbers & Recharts SVG render -> zero console errors | `1440x900` & `390x844` |
| **E2E-2: Lead -> AI Score -> Convert** | Create new Lead -> click `Score with AI` -> inspect rationale tooltip -> click `Convert to Deal` -> verify Deal appears in Pipeline | `1440x900` |
| **E2E-3: Kanban Stage Move & AI Studio** | Open Deal Inspector -> generate AI Summary -> generate AI Follow-up Draft -> edit text -> click `Approve & Send` -> verify `EMAIL_SENT` in timeline & move deal stage | `1440x900` |
| **E2E-4: CSV Import & Analytics** | Upload test CSV -> map headers -> verify job completion badge -> open `/analytics` & `/settings/ai-usage` and confirm token log row | `1440x900` |
| **E2E-5: Mobile Navigation & Accessibility** | Open `/pipeline` at `390px` width -> move deal via mobile stage selector -> run `@axe-core/playwright` check (`0` critical/serious violations) | `390x844` |

---

## 4. Test Data Management & CI Quality Gates

- **Isolation:** Every integration test file spins up a clean in-memory `@electric-sql/pglite` instance (`new PGlite()`), pushes the Prisma schema once per suite, and wraps or truncates tables between test cases. No shared mutable DB state between specs.
- **Deterministic Clocks & IDs:** Reminder sweeps and monthly quota tests inject a deterministic `ClockService` so overdue/billing-period boundaries run reliably without `sleep()`.
- **Pre-Merge CI Gate:**
  1. `npm run typecheck` (Backend + Frontend strict TypeScript)
  2. `npm run lint` (ESLint + Prettier)
  3. `npm run test:unit && npm run test:integration` (100% pass required)
  4. `npm run build` (Next.js production build + NestJS build)
  5. `npm run test:e2e` (Playwright headless Chromium smoke + critical flows)
