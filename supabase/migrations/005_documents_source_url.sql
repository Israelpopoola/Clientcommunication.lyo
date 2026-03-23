-- Migration 005: add source_url to documents table
-- Allows IRS publications (and other documents) to carry an optional link URL
-- Apply in Supabase SQL editor

ALTER TABLE documents
  ADD COLUMN IF NOT EXISTS source_url TEXT;
