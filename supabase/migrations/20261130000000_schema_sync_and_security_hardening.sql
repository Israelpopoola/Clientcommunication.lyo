-- ============================================================
-- Schema sync + security hardening
--
-- Part 1 brings the migrations in line with what the application
-- code already uses (objects that were created by hand in the
-- hosted project and never captured in a migration).
-- Part 2 closes privilege-escalation and cross-tenant read paths
-- that were reachable with the public anon key.
--
-- Idempotent: safe to run on a fresh database or on the existing one.
-- ============================================================


-- ============================================================
-- PART 1 — SCHEMA SYNC
-- ============================================================

-- ---- pgvector for semantic document search ------------------
CREATE EXTENSION IF NOT EXISTS vector;

ALTER TABLE document_chunks
  ADD COLUMN IF NOT EXISTS source_type  TEXT,           -- e.g. 'irs_publication'
  ADD COLUMN IF NOT EXISTS source_label TEXT,           -- citation label shown to clients
  ADD COLUMN IF NOT EXISTS embedding    vector(1536);   -- text-embedding-ada-002

CREATE INDEX IF NOT EXISTS idx_chunks_embedding
  ON document_chunks USING hnsw (embedding vector_cosine_ops);

-- Cosine-similarity search, scoped to one firm's active documents.
CREATE OR REPLACE FUNCTION match_document_chunks(
  query_embedding vector(1536),
  match_threshold FLOAT,
  match_count     INT,
  match_firm_id   UUID
)
RETURNS TABLE(
  id           UUID,
  document_id  UUID,
  content      TEXT,
  similarity   FLOAT,
  source_label TEXT
)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public, extensions
AS $$
  SELECT
    dc.id,
    dc.document_id,
    dc.content,
    (1 - (dc.embedding <=> query_embedding))::FLOAT AS similarity,
    dc.source_label
  FROM document_chunks dc
  JOIN documents d ON d.id = dc.document_id
  WHERE dc.firm_id = match_firm_id
    AND d.is_active = TRUE
    AND dc.embedding IS NOT NULL
    AND 1 - (dc.embedding <=> query_embedding) >= match_threshold
  ORDER BY dc.embedding <=> query_embedding
  LIMIT match_count;
$$;

-- ---- Channels (web portal, GHL, WhatsApp/SMS) ---------------
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'web';
ALTER TABLE messages      ADD COLUMN IF NOT EXISTS channel TEXT NOT NULL DEFAULT 'web';

-- ---- Phone linking -----------------------------------------
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS phone_number   TEXT,
  ADD COLUMN IF NOT EXISTS phone_verified BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_profiles_phone_number ON profiles(phone_number);

CREATE TABLE IF NOT EXISTS whatsapp_verification_codes (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  phone_number  TEXT NOT NULL,
  email         TEXT NOT NULL,
  code          TEXT NOT NULL,
  expires_at    TIMESTAMPTZ NOT NULL,
  used          BOOLEAN NOT NULL DEFAULT FALSE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_wa_codes_phone
  ON whatsapp_verification_codes(phone_number) WHERE used = FALSE;

-- Server-only table: RLS on with no policies = no anon/authenticated access.
ALTER TABLE whatsapp_verification_codes ENABLE ROW LEVEL SECURITY;

-- ---- Client-uploaded documents (per conversation) -----------
CREATE TABLE IF NOT EXISTS client_documents (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  firm_id           UUID NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  client_id         UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  conversation_id   UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  uploaded_by       UUID REFERENCES profiles(id) ON DELETE SET NULL,
  uploader_role     user_role NOT NULL,
  storage_path      TEXT NOT NULL,
  file_name         TEXT NOT NULL,
  file_size         INTEGER,
  mime_type         TEXT,
  extracted_text    TEXT,
  extraction_status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'done' | 'failed'
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_client_docs_conversation ON client_documents(conversation_id);
CREATE INDEX IF NOT EXISTS idx_client_docs_firm         ON client_documents(firm_id);

ALTER TABLE client_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "client_docs_read" ON client_documents;
CREATE POLICY "client_docs_read" ON client_documents
  FOR SELECT USING (
    client_id = auth.uid()
    OR (firm_id = get_user_firm_id() AND get_user_role() = 'firm_user')
  );

-- ---- Storage buckets (private; served via short-lived signed URLs) ----
INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', FALSE),
       ('client-documents', 'client-documents', FALSE)
ON CONFLICT (id) DO NOTHING;


-- ============================================================
-- PART 2 — SECURITY HARDENING
-- ============================================================

-- ---- 1. Profiles: read-only to their owner ------------------
-- Previously FOR ALL, so any signed-in user could PATCH their own row via
-- the public REST API and set role = 'firm_user' + firm_id = <any firm>,
-- gaining staff access to that firm. All writes go through the service role.
DROP POLICY IF EXISTS "profiles_self_access" ON profiles;
DROP POLICY IF EXISTS "profiles_self_read"   ON profiles;
CREATE POLICY "profiles_self_read" ON profiles
  FOR SELECT USING (id = auth.uid());

-- ---- 2. Firms: read-only to their members -------------------
-- Previously FOR ALL, so a firm user could set subscription_status = 'active'
-- without paying. Settings changes go through /api/settings (allow-listed fields).
DROP POLICY IF EXISTS "firms_firm_user_access" ON firms;
DROP POLICY IF EXISTS "firms_member_read"      ON firms;
CREATE POLICY "firms_member_read" ON firms
  FOR SELECT USING (id = get_user_firm_id());

-- ---- 3. Never trust role from signup metadata ---------------
-- raw_user_meta_data is user-controlled (supabase.auth.signUp({ options: { data } })).
-- Every new user starts as a client; firm signup promotes via the service role.
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO profiles (id, email, full_name, role)
  VALUES (NEW.id, NEW.email, NEW.raw_user_meta_data->>'full_name', 'client');
  RETURN NEW;
END;
$$;

-- ---- 4. Storage: no direct client access ------------------
-- The old policies let ANY firm_user read/upload objects in the 'documents'
-- bucket regardless of firm. The app only touches storage server-side (service
-- role) and hands out short-lived signed URLs after its own ownership checks.
DROP POLICY IF EXISTS "firm_users_upload_docs" ON storage.objects;
DROP POLICY IF EXISTS "firm_users_read_docs"   ON storage.objects;

-- ---- 5. Lock down SECURITY DEFINER RPCs ---------------------
-- These bypass RLS and take a firm_id argument, so anyone holding the public
-- anon key could call them over PostgREST and read another firm's documents
-- or tamper with counters. Only the server (service role) may call them.
DO $$
DECLARE fn TEXT;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'search_document_chunks(uuid, text, integer)',
    'match_document_chunks(vector, double precision, integer, uuid)',
    'increment_qa_use_count(uuid[])',
    'increment_ai_handled_count(uuid)',
    'get_firm_message_stats(uuid, timestamptz)',
    'get_firm_flagged_messages(uuid, timestamptz)'
  ] LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
  END LOOP;
END $$;
