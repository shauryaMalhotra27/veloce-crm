-- Custom partial unique indexes, GIN indexes, and CHECK constraints from DATABASE_DESIGN.md

CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_org_email_active
  ON leads (organization_id, lower(email)) WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_leads_org_score_created
  ON leads (organization_id, ai_score DESC NULLS LAST, created_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_leads_tags_gin
  ON leads USING GIN (tags);

CREATE INDEX IF NOT EXISTS idx_tasks_pending_reminders
  ON tasks (reminder_at ASC)
  WHERE reminder_sent_at IS NULL AND status IN ('TODO', 'IN_PROGRESS');

ALTER TABLE leads
  ADD CONSTRAINT chk_leads_estimated_value_non_neg CHECK (estimated_value_cents >= 0),
  ADD CONSTRAINT chk_leads_ai_score_range CHECK (ai_score IS NULL OR (ai_score >= 0 AND ai_score <= 100));

ALTER TABLE deals
  ADD CONSTRAINT chk_deals_amount_non_neg CHECK (amount_cents >= 0),
  ADD CONSTRAINT chk_deals_probability_range CHECK (probability >= 0 AND probability <= 100);

ALTER TABLE tasks
  ADD CONSTRAINT chk_tasks_polymorphic_parent CHECK (lead_id IS NOT NULL OR contact_id IS NOT NULL OR deal_id IS NOT NULL);

ALTER TABLE activities
  ADD CONSTRAINT chk_activities_polymorphic_parent CHECK (lead_id IS NOT NULL OR contact_id IS NOT NULL OR deal_id IS NOT NULL);

ALTER TABLE email_drafts
  ADD CONSTRAINT chk_email_drafts_human_approval CHECK (status != 'SENT' OR (approved_by_id IS NOT NULL AND approved_at IS NOT NULL));
