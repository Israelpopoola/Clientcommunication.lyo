-- 002_firm_signup_fields.sql
-- Adds industry and Leo greeting_message to the firms table.
-- Apply via: Supabase dashboard → SQL Editor, or: supabase db push

ALTER TABLE firms
  ADD COLUMN IF NOT EXISTS industry TEXT,
  ADD COLUMN IF NOT EXISTS greeting_message TEXT;
