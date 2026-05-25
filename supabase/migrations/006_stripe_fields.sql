-- supabase/migrations/006_stripe_fields.sql
ALTER TABLE firms
  ADD COLUMN IF NOT EXISTS stripe_customer_id     TEXT,
  ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT,
  ADD COLUMN IF NOT EXISTS subscription_status    TEXT NOT NULL DEFAULT 'inactive',
  ADD COLUMN IF NOT EXISTS subscription_plan      TEXT;

COMMENT ON COLUMN firms.subscription_status IS 'inactive | active | past_due | canceled';
COMMENT ON COLUMN firms.subscription_plan   IS 'starter | growth | pro';
