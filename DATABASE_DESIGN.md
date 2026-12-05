# VeloceCRM — Database Design

**Database Engine:** PostgreSQL 16 (Production via `@prisma/adapter-pg`) / Embedded PGlite (Local via `pglite-prisma-adapter`)  
**ORM:** Prisma 7 (`prisma.config.ts` + `prisma/schema.prisma`)  
**Primary Key Strategy:** UUIDv4 (`@default(uuid())`) for non-enumerable external IDs  
**Financial Values:** Stored exclusively as signed integer minor units (`amountCents`, `estimatedValueCents`, `estimatedCostUsdMicros`)—never floating-point floats.

---

## 1. Entity Relationship Diagram

```mermaid
erDiagram
    Organization ||--o{ Membership : "has members"
    User ||--o{ Membership : "belongs to orgs"
    User ||--o{ RefreshSession : "authenticates"
    Organization ||--o{ RefreshSession : "scopes session"
    Organization ||--o{ Company : "owns"
    Organization ||--o{ Lead : "owns"
    Organization ||--o{ Contact : "owns"
    Organization ||--o{ Pipeline : "defines"
    Pipeline ||--o{ PipelineStage : "contains ordered"
    Organization ||--o{ Deal : "owns"
    PipelineStage ||--o{ Deal : "holds"
    Company ||--o{ Lead : "associated with"
    Company ||--o{ Contact : "employs"
    Company ||--o{ Deal : "account for"
    Contact ||--o{ Deal : "primary contact"
    Lead ||--o{ Task : "tracks"
    Contact ||--o{ Task : "tracks"
    Deal ||--o{ Task : "tracks"
    Lead ||--o{ Activity : "logs"
    Contact ||--o{ Activity : "logs"
    Deal ||--o{ Activity : "logs"
    Organization ||--o{ EmailTemplate : "shares"
    Organization ||--o{ EmailDraft : "stores"
    EmailTemplate ||--o{ EmailDraft : "seeds"
    Organization ||--o{ AiExecutionLog : "meters AI"
    Organization ||--o{ ImportJob : "imports CSV"
    Organization ||--o| Subscription : "subscribes"
    Subscription ||--o{ BillingInvoice : "generates"
    Organization ||--o{ AuditLog : "audits"
```

---

## 2. Complete Table & Column Specifications

### 2.1 Tenancy & Identity Tables

#### `organizations`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK, `gen_random_uuid()` | Tenant boundary ID |
| `name` | `VARCHAR(120)` | NOT NULL | Display workspace name |
| `slug` | `VARCHAR(80)` | NOT NULL, UNIQUE | URL-safe identifier (`acme-sales`) |
| `plan_tier` | `PlanTier` | NOT NULL, DEFAULT `'FREE'` | Enum: `FREE`, `PRO`, `TEAM` |
| `billing_email` | `VARCHAR(255)` | NOT NULL | Invoice contact email |
| `stripe_customer_id` | `VARCHAR(120)` | NULL, UNIQUE | Nullable in Free/Sandbox mode |
| `ai_monthly_token_limit` | `INTEGER` | NOT NULL, DEFAULT `50000` | Plan quota cap |
| `ai_tokens_used_this_period` | `INTEGER` | NOT NULL, DEFAULT `0` | Reset on billing period rollover |
| `default_currency` | `CHAR(3)` | NOT NULL, DEFAULT `'USD'` | ISO 4217 currency code |
| `timezone` | `VARCHAR(64)` | NOT NULL, DEFAULT `'UTC'` | IANA timezone |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | Prisma `@updatedAt` |

#### `users`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `email` | `VARCHAR(255)` | NOT NULL, UNIQUE | Stored lowercase trimmed |
| `password_hash` | `TEXT` | NOT NULL | `bcryptjs` hash (cost 12) |
| `full_name` | `VARCHAR(120)` | NOT NULL | |
| `avatar_url` | `TEXT` | NULL | Optional profile image |
| `is_active` | `BOOLEAN` | NOT NULL, DEFAULT `true` | Soft disable account |
| `password_reset_token_hash` | `TEXT` | NULL | Single-use SHA-256 token |
| `password_reset_expires_at` | `TIMESTAMPTZ` | NULL | 30-min expiry |
| `last_login_at` | `TIMESTAMPTZ` | NULL | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `memberships`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `organization_id` | `UUID` | FK -> `organizations.id` (`CASCADE`), NOT NULL | |
| `user_id` | `UUID` | FK -> `users.id` (`CASCADE`), NOT NULL | |
| `role` | `MembershipRole` | NOT NULL, DEFAULT `'REP'` | `OWNER`, `ADMIN`, `MANAGER`, `REP`, `VIEWER` |
| `status` | `MembershipStatus` | NOT NULL, DEFAULT `'ACTIVE'` | `INVITED`, `ACTIVE`, `SUSPENDED` |
| `invited_by_id` | `UUID` | FK -> `users.id` (`SET NULL`), NULL | |
| `joined_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |
| *Constraint* | `UNIQUE` | `(organization_id, user_id)` | One role per user per org |

#### `refresh_sessions`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `user_id` | `UUID` | FK -> `users.id` (`CASCADE`), NOT NULL | |
| `organization_id` | `UUID` | FK -> `organizations.id` (`CASCADE`), NOT NULL | Active tenant in session |
| `family_id` | `UUID` | NOT NULL | Detects token replay across rotation chain |
| `token_hash` | `VARCHAR(128)` | NOT NULL, UNIQUE | SHA-256 of opaque refresh secret |
| `user_agent` | `VARCHAR(255)` | NULL | |
| `ip_address` | `VARCHAR(45)` | NULL | |
| `expires_at` | `TIMESTAMPTZ` | NOT NULL | |
| `revoked_at` | `TIMESTAMPTZ` | NULL | Set upon rotation or logout |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |

---

### 2.2 Core CRM Entities

#### `companies`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `organization_id` | `UUID` | FK -> `organizations.id` (`CASCADE`), NOT NULL | Tenant isolation key |
| `owner_id` | `UUID` | FK -> `users.id` (`SET NULL`), NULL | Assigned rep |
| `name` | `VARCHAR(160)` | NOT NULL | Company name |
| `domain` | `VARCHAR(160)` | NULL | Normalized root domain (`acme.io`) |
| `industry` | `VARCHAR(80)` | NULL | |
| `size_band` | `VARCHAR(40)` | NULL | `1-10`, `11-50`, `51-200`, `201+` |
| `annual_revenue_cents` | `BIGINT` | NULL | Optional estimated ARR |
| `website` | `VARCHAR(255)` | NULL | |
| `city` | `VARCHAR(80)` | NULL | |
| `country` | `VARCHAR(80)` | NULL | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | |
| `deleted_at` | `TIMESTAMPTZ` | NULL | Soft-delete |

#### `leads`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `organization_id` | `UUID` | FK -> `organizations.id` (`CASCADE`), NOT NULL | |
| `company_id` | `UUID` | FK -> `companies.id` (`SET NULL`), NULL | Optional matched company |
| `owner_id` | `UUID` | FK -> `users.id` (`SET NULL`), NULL | Assigned sales rep |
| `first_name` | `VARCHAR(80)` | NOT NULL | |
| `last_name` | `VARCHAR(80)` | NOT NULL | |
| `email` | `VARCHAR(255)` | NOT NULL | Lowercased |
| `phone` | `VARCHAR(40)` | NULL | |
| `job_title` | `VARCHAR(120)` | NULL | |
| `company_name_raw` | `VARCHAR(160)` | NULL | Used pre-conversion |
| `source` | `LeadSource` | NOT NULL, DEFAULT `'MANUAL'` | `WEB_FORM`, `CSV_IMPORT`, `REFERRAL`, `LINKEDIN`, `OUTBOUND`, `MANUAL` |
| `status` | `LeadStatus` | NOT NULL, DEFAULT `'NEW'` | `NEW`, `CONTACTED`, `QUALIFIED`, `UNQUALIFIED`, `CONVERTED` |
| `estimated_value_cents` | `INTEGER` | NOT NULL, DEFAULT `0` | Non-negative check (`>= 0`) |
| `ai_score` | `SMALLINT` | NULL | `0..100` validated score |
| `ai_score_tier` | `AiScoreTier` | NULL | `HOT` (>=75), `WARM` (40–74), `COLD` (<40) |
| `ai_score_rationale` | `JSONB` | NULL | `{ positiveSignals, riskFactors, recommendedNextStep, evidenceRefs }` |
| `ai_last_scored_at` | `TIMESTAMPTZ` | NULL | |
| `tags` | `TEXT[]` | NOT NULL, DEFAULT `'{}'` | |
| `custom_fields` | `JSONB` | NOT NULL, DEFAULT `'{}'` | Flexible metadata |
| `converted_contact_id` | `UUID` | NULL | Back-reference post conversion |
| `converted_deal_id` | `UUID` | NULL | Back-reference post conversion |
| `converted_at` | `TIMESTAMPTZ` | NULL | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | |
| `deleted_at` | `TIMESTAMPTZ` | NULL | |

#### `contacts`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `organization_id` | `UUID` | FK -> `organizations.id` (`CASCADE`), NOT NULL | |
| `company_id` | `UUID` | FK -> `companies.id` (`SET NULL`), NULL | |
| `owner_id` | `UUID` | FK -> `users.id` (`SET NULL`), NULL | |
| `first_name` | `VARCHAR(80)` | NOT NULL | |
| `last_name` | `VARCHAR(80)` | NOT NULL | |
| `email` | `VARCHAR(255)` | NOT NULL | |
| `phone` | `VARCHAR(40)` | NULL | |
| `job_title` | `VARCHAR(120)` | NULL | |
| `linkedin_url` | `VARCHAR(255)` | NULL | |
| `lifecycle_stage` | `ContactLifecycle` | NOT NULL, DEFAULT `'OPPORTUNITY'` | `SUBSCRIBER`, `OPPORTUNITY`, `CUSTOMER`, `EVANGELIST` |
| `ai_summary` | `JSONB` | NULL | Structured latest customer brief |
| `ai_summary_updated_at` | `TIMESTAMPTZ` | NULL | |
| `last_contacted_at` | `TIMESTAMPTZ` | NULL | Updated on sent email/logged call |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | |
| `deleted_at` | `TIMESTAMPTZ` | NULL | |

---

### 2.3 Sales Pipeline & Deal Tables

#### `pipelines`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `organization_id` | `UUID` | FK -> `organizations.id` (`CASCADE`), NOT NULL | |
| `name` | `VARCHAR(100)` | NOT NULL | e.g., `"Default B2B Sales"` |
| `is_default` | `BOOLEAN` | NOT NULL, DEFAULT `false` | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `pipeline_stages`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `organization_id` | `UUID` | FK -> `organizations.id` (`CASCADE`), NOT NULL | |
| `pipeline_id` | `UUID` | FK -> `pipelines.id` (`CASCADE`), NOT NULL | |
| `name` | `VARCHAR(80)` | NOT NULL | e.g., `"Proposal Sent"` |
| `slug` | `VARCHAR(80)` | NOT NULL | |
| `position` | `SMALLINT` | NOT NULL | Sort order on Kanban board |
| `win_probability` | `SMALLINT` | NOT NULL | `0..100` |
| `color_hex` | `CHAR(7)` | NOT NULL, DEFAULT `'#2563EB'` | Stage accent indicator |
| `is_won_stage` | `BOOLEAN` | NOT NULL, DEFAULT `false` | Marks deal `WON` on drop |
| `is_lost_stage` | `BOOLEAN` | NOT NULL, DEFAULT `false` | Marks deal `LOST` on drop |
| *Constraint* | `UNIQUE` | `(pipeline_id, position)` | Deterministic ordering |

#### `deals`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `organization_id` | `UUID` | FK -> `organizations.id` (`CASCADE`), NOT NULL | |
| `pipeline_id` | `UUID` | FK -> `pipelines.id` (`RESTRICT`), NOT NULL | |
| `stage_id` | `UUID` | FK -> `pipeline_stages.id` (`RESTRICT`), NOT NULL | |
| `company_id` | `UUID` | FK -> `companies.id` (`SET NULL`), NULL | |
| `primary_contact_id` | `UUID` | FK -> `contacts.id` (`SET NULL`), NULL | |
| `owner_id` | `UUID` | FK -> `users.id` (`SET NULL`), NULL | |
| `title` | `VARCHAR(160)` | NOT NULL | e.g., `"Acme Corp — Annual Enterprise"` |
| `amount_cents` | `INTEGER` | NOT NULL, DEFAULT `0` | `>= 0` |
| `currency` | `CHAR(3)` | NOT NULL, DEFAULT `'USD'` | |
| `probability` | `SMALLINT` | NOT NULL, DEFAULT `25` | `0..100` |
| `expected_close_date` | `DATE` | NULL | |
| `actual_close_date` | `TIMESTAMPTZ` | NULL | Set when moved to Won/Lost |
| `status` | `DealStatus` | NOT NULL, DEFAULT `'OPEN'` | `OPEN`, `WON`, `LOST` |
| `lost_reason` | `VARCHAR(160)` | NULL | Required if `status = LOST` |
| `position_in_stage` | `INTEGER` | NOT NULL, DEFAULT `0` | Card vertical order |
| `ai_summary` | `JSONB` | NULL | Deal brief & next-best-action |
| `last_activity_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | Detects stale deals |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | |
| `deleted_at` | `TIMESTAMPTZ` | NULL | |

---

### 2.4 Tasks, Activities, Templates & Email Studio

#### `tasks`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `organization_id` | `UUID` | FK -> `organizations.id` (`CASCADE`), NOT NULL | |
| `assignee_id` | `UUID` | FK -> `users.id` (`CASCADE`), NOT NULL | |
| `created_by_id` | `UUID` | FK -> `users.id` (`SET NULL`), NULL | |
| `lead_id` | `UUID` | FK -> `leads.id` (`CASCADE`), NULL | Polymorphic link |
| `contact_id` | `UUID` | FK -> `contacts.id` (`CASCADE`), NULL | |
| `deal_id` | `UUID` | FK -> `deals.id` (`CASCADE`), NULL | |
| `title` | `VARCHAR(160)` | NOT NULL | |
| `description` | `TEXT` | NULL | |
| `task_type` | `TaskType` | NOT NULL, DEFAULT `'FOLLOW_UP'` | `CALL`, `EMAIL`, `MEETING`, `FOLLOW_UP`, `DEMO`, `OTHER` |
| `priority` | `TaskPriority` | NOT NULL, DEFAULT `'MEDIUM'` | `LOW`, `MEDIUM`, `HIGH`, `URGENT` |
| `status` | `TaskStatus` | NOT NULL, DEFAULT `'TODO'` | `TODO`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED` |
| `due_at` | `TIMESTAMPTZ` | NOT NULL | |
| `reminder_at` | `TIMESTAMPTZ` | NULL | |
| `reminder_sent_at` | `TIMESTAMPTZ` | NULL | Idempotency marker |
| `completed_at` | `TIMESTAMPTZ` | NULL | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `activities`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `organization_id` | `UUID` | FK -> `organizations.id` (`CASCADE`), NOT NULL | |
| `actor_id` | `UUID` | FK -> `users.id` (`SET NULL`), NULL | |
| `lead_id` | `UUID` | FK -> `leads.id` (`CASCADE`), NULL | |
| `contact_id` | `UUID` | FK -> `contacts.id` (`CASCADE`), NULL | |
| `deal_id` | `UUID` | FK -> `deals.id` (`CASCADE`), NULL | |
| `activity_type` | `ActivityType` | NOT NULL | `NOTE`, `EMAIL_SENT`, `EMAIL_DRAFTED`, `CALL_LOGGED`, `STAGE_CHANGED`, `TASK_COMPLETED`, `AI_SCORED`, `LEAD_CONVERTED`, `CSV_IMPORTED` |
| `subject` | `VARCHAR(200)` | NOT NULL | |
| `body` | `TEXT` | NULL | |
| `metadata` | `JSONB` | NOT NULL, DEFAULT `'{}'` | e.g., `{ fromStage, toStage, durationMin }` |
| `occurred_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |

#### `email_templates`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `organization_id` | `UUID` | FK -> `organizations.id` (`CASCADE`), NOT NULL | |
| `created_by_id` | `UUID` | FK -> `users.id` (`SET NULL`), NULL | |
| `name` | `VARCHAR(120)` | NOT NULL | |
| `category` | `EmailCategory` | NOT NULL | `COLD_OUTREACH`, `FOLLOW_UP`, `PROPOSAL`, `RENEWAL`, `CHECK_IN` |
| `subject_template` | `VARCHAR(200)` | NOT NULL | Supports `{{variable}}` |
| `body_template` | `TEXT` | NOT NULL | |
| `variables` | `TEXT[]` | NOT NULL, DEFAULT `'{}'` | Extracted placeholders |
| `is_shared` | `BOOLEAN` | NOT NULL, DEFAULT `true` | Visible across org |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

#### `email_drafts`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `organization_id` | `UUID` | FK -> `organizations.id` (`CASCADE`), NOT NULL | |
| `author_id` | `UUID` | FK -> `users.id` (`CASCADE`), NOT NULL | |
| `template_id` | `UUID` | FK -> `email_templates.id` (`SET NULL`), NULL | |
| `lead_id` | `UUID` | FK -> `leads.id` (`SET NULL`), NULL | |
| `contact_id` | `UUID` | FK -> `contacts.id` (`SET NULL`), NULL | |
| `deal_id` | `UUID` | FK -> `deals.id` (`SET NULL`), NULL | |
| `recipient_email` | `VARCHAR(255)` | NOT NULL | |
| `subject` | `VARCHAR(200)` | NOT NULL | |
| `body_text` | `TEXT` | NOT NULL | |
| `body_html` | `TEXT` | NOT NULL | Rendered sanitized HTML |
| `tone` | `EmailTone` | NOT NULL, DEFAULT `'FRIENDLY'` | `FORMAL`, `FRIENDLY`, `CONCISE`, `PERSUASIVE` |
| `status` | `EmailDraftStatus` | NOT NULL, DEFAULT `'DRAFT'` | `DRAFT`, `PENDING_APPROVAL`, `APPROVED`, `SENT`, `FAILED` |
| `generated_by_ai` | `BOOLEAN` | NOT NULL, DEFAULT `false` | |
| `ai_prompt_version` | `VARCHAR(40)` | NULL | e.g., `crm.followup_email@v1.3.0` |
| `approved_by_id` | `UUID` | FK -> `users.id` (`SET NULL`), NULL | Human approval audit |
| `approved_at` | `TIMESTAMPTZ` | NULL | |
| `sent_at` | `TIMESTAMPTZ` | NULL | |
| `provider_message_id` | `VARCHAR(160)` | NULL | Resend ID or `sandbox-...` |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |
| `updated_at` | `TIMESTAMPTZ` | NOT NULL | |

---

### 2.5 AI FinOps, CSV Imports, Billing & Audit

#### `ai_execution_logs`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `organization_id` | `UUID` | FK -> `organizations.id` (`CASCADE`), NOT NULL | |
| `user_id` | `UUID` | FK -> `users.id` (`SET NULL`), NULL | |
| `feature` | `AiFeature` | NOT NULL | `LEAD_SCORE`, `CUSTOMER_SUMMARY`, `FOLLOW_UP_EMAIL`, `NEXT_BEST_ACTION` |
| `prompt_key` | `VARCHAR(64)` | NOT NULL | e.g., `crm.lead_score` |
| `prompt_version` | `VARCHAR(24)` | NOT NULL | e.g., `v1.2.0` |
| `model_name` | `VARCHAR(64)` | NOT NULL | e.g., `gemini-3.5-flash-lite` |
| `provider_mode` | `AiProviderMode` | NOT NULL | `LIVE_GEMINI`, `SANDBOX` |
| `entity_type` | `VARCHAR(32)` | NOT NULL | `LEAD`, `CONTACT`, `DEAL` |
| `entity_id` | `UUID` | NOT NULL | |
| `input_tokens` | `INTEGER` | NOT NULL, DEFAULT `0` | |
| `output_tokens` | `INTEGER` | NOT NULL, DEFAULT `0` | |
| `total_tokens` | `INTEGER` | NOT NULL, DEFAULT `0` | |
| `estimated_cost_usd_micros` | `INTEGER` | NOT NULL, DEFAULT `0` | Microdollars (`1 USD = 1,000,000`) |
| `latency_ms` | `INTEGER` | NOT NULL | |
| `status` | `AiExecutionStatus` | NOT NULL | `SUCCESS`, `VALIDATION_ERROR`, `FALLBACK`, `FAILED` |
| `validation_passed` | `BOOLEAN` | NOT NULL | |
| `raw_output_json` | `JSONB` | NULL | Audited structured response |
| `error_message` | `TEXT` | NULL | |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |

#### `import_jobs`
| Column | Type | Constraints / Default | Notes |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | PK | |
| `organization_id` | `UUID` | FK -> `organizations.id` (`CASCADE`), NOT NULL | |
| `uploaded_by_id` | `UUID` | FK -> `users.id` (`SET NULL`), NULL | |
| `entity_type` | `ImportEntityType` | NOT NULL | `LEAD`, `CONTACT`, `COMPANY` |
| `filename` | `VARCHAR(255)` | NOT NULL | Sanitized original filename |
| `storage_path` | `TEXT` | NOT NULL | Local/S3 path |
| `status` | `ImportJobStatus` | NOT NULL, DEFAULT `'QUEUED'` | `QUEUED`, `PROCESSING`, `COMPLETED`, `PARTIAL_FAILURE`, `FAILED` |
| `total_rows` | `INTEGER` | NOT NULL, DEFAULT `0` | |
| `processed_rows` | `INTEGER` | NOT NULL, DEFAULT `0` | |
| `created_rows` | `INTEGER` | NOT NULL, DEFAULT `0` | |
| `updated_rows` | `INTEGER` | NOT NULL, DEFAULT `0` | |
| `skipped_rows` | `INTEGER` | NOT NULL, DEFAULT `0` | |
| `error_rows` | `JSONB` | NOT NULL, DEFAULT `'[]'` | `[{ rowNumber, field, reason }]` |
| `column_mapping` | `JSONB` | NOT NULL | Maps CSV headers -> CRM fields |
| `created_at` | `TIMESTAMPTZ` | NOT NULL, DEFAULT `NOW()` | |
| `completed_at` | `TIMESTAMPTZ` | NULL | |

#### `subscriptions` & `billing_invoices` & `audit_logs`
- `subscriptions`: `id`, `organization_id (UNIQUE FK)`, `plan_tier`, `status` (`TRIALING`, `ACTIVE`, `PAST_DUE`, `CANCELED`), `stripe_subscription_id`, `seat_limit`, `lead_limit`, `ai_token_monthly_limit`, `current_period_start`, `current_period_end`, `cancel_at_period_end`, `created_at`, `updated_at`.
- `billing_invoices`: `id`, `organization_id (FK)`, `subscription_id (FK)`, `stripe_invoice_id (UNIQUE nullable)`, `amount_cents`, `currency`, `status` (`DRAFT`, `OPEN`, `PAID`, `VOID`), `period_start`, `period_end`, `paid_at`, `created_at`.
- `audit_logs`: `id`, `organization_id (FK)`, `actor_id (FK nullable)`, `action`, `resource_type`, `resource_id`, `ip_address`, `user_agent`, `diff_json (JSONB)`, `created_at`.

---

## 3. Indexing Strategy

Every index leads with `organization_id` so multi-tenant queries achieve tight index-only or narrow B-tree range scans:

```sql
-- Multi-tenant Lead triage & deduplication
CREATE UNIQUE INDEX uq_leads_org_email_active
  ON leads (organization_id, lower(email)) WHERE deleted_at IS NULL;
CREATE INDEX idx_leads_org_score_created
  ON leads (organization_id, ai_score DESC NULLS LAST, created_at DESC)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_leads_org_status_owner
  ON leads (organization_id, status, owner_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_leads_tags_gin ON leads USING GIN (tags);

-- Kanban Deal Board & Revenue Analytics
CREATE INDEX idx_deals_org_pipeline_stage_pos
  ON deals (organization_id, pipeline_id, stage_id, position_in_stage)
  WHERE deleted_at IS NULL;
CREATE INDEX idx_deals_org_status_close
  ON deals (organization_id, status, actual_close_date DESC)
  WHERE deleted_at IS NULL;

-- Task Queue & Reminder Worker Sweep
CREATE INDEX idx_tasks_org_assignee_due
  ON tasks (organization_id, assignee_id, status, due_at ASC);
CREATE INDEX idx_tasks_pending_reminders
  ON tasks (reminder_at ASC)
  WHERE reminder_sent_at IS NULL AND status IN ('TODO', 'IN_PROGRESS');

-- Activity Timeline & AI FinOps Telemetry
CREATE INDEX idx_activities_deal_occurred
  ON activities (organization_id, deal_id, occurred_at DESC) WHERE deal_id IS NOT NULL;
CREATE INDEX idx_activities_lead_occurred
  ON activities (organization_id, lead_id, occurred_at DESC) WHERE lead_id IS NOT NULL;
CREATE INDEX idx_ai_logs_org_feature_created
  ON ai_execution_logs (organization_id, feature, created_at DESC);
```

---

## 4. Database Validation Rules & Constraints

1. **Non-Negative Money & Probability Bounds:** `CHECK (estimated_value_cents >= 0)`, `CHECK (amount_cents >= 0)`, `CHECK (probability BETWEEN 0 AND 100)`, `CHECK (ai_score IS NULL OR ai_score BETWEEN 0 AND 100)`.
2. **Polymorphic Integrity:** `tasks` and `activities` enforce `CHECK (lead_id IS NOT NULL OR contact_id IS NOT NULL OR deal_id IS NOT NULL)` so orphaned records cannot be created.
3. **Human Approval Guarantee:** `email_drafts` enforces `CHECK (status != 'SENT' OR (approved_by_id IS NOT NULL AND approved_at IS NOT NULL))`.

---

## 5. Seed & Sample Data Blueprint

`prisma/seed.ts` populates a realistic, immediately demoable workspace (**"Northstar Digital Studio"** — Pro Plan):
- **Users (4):** `alex.mercer@northstar.io` (`OWNER`), `priya.nair@northstar.io` (`MANAGER`), `marcus.cole@northstar.io` (`REP`), `elena.rostova@northstar.io` (`VIEWER`) — password `DemoUser123!`.
- **Companies (6):** *Kestrel Logistics*, *Aurelia FinTech*, *Bluepeak Health*, *Veridian Retail*, *Cinder Robotics*, *Harborline Media*.
- **Leads (12):** Spanning `NEW`, `CONTACTED`, `QUALIFIED`, `UNQUALIFIED`, `CONVERTED` with realistic `aiScore` values (`91 HOT`, `82 HOT`, `63 WARM`, `28 COLD`) and JSON rationales.
- **Contacts (8) & Deals (10):** Distributed across all 6 pipeline stages totaling `$248,500` active pipeline + `$94,000` Closed Won across the last 4 months so Recharts charts render rich historical curves immediately.
- **Tasks (10), Activities (24), Email Templates (4), Email Drafts (3), & AI Execution Logs (8):** Complete timeline data with overdue tasks, approved/sent emails, and metered Gemini/Sandbox token records.
