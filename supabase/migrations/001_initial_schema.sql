-- ============================================================
-- Client Communication Automation Platform - Initial Schema
-- ============================================================
-- Run this migration in your Supabase SQL editor or via the
-- Supabase CLI: supabase db push
-- ============================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm"; -- for fuzzy text search on Q&A

-- ============================================================
-- ENUMS
-- ============================================================

CREATE TYPE user_role AS ENUM ('client', 'firm_user');

CREATE TYPE conversation_status AS ENUM (
  'active',        -- AI is handling
  'pending_review',-- AI flagged, waiting for firm review
  'taken_over',    -- Firm user is manually responding
  'resolved'       -- Conversation closed
);

CREATE TYPE message_sender AS ENUM ('client', 'ai', 'firm_user');

CREATE TYPE message_status AS ENUM (
  'pending_approval', -- In approval window, not sent yet
  'sent',             -- Delivered to client
  'rejected',         -- Firm rejected AI response
  'edited_sent'       -- Firm edited then sent
);

CREATE TYPE keyword_severity AS ENUM ('low', 'medium', 'high', 'critical');

-- ============================================================
-- PROFILES TABLE
-- Extends Supabase auth.users with application-level metadata
-- ============================================================

CREATE TABLE profiles (
  id            UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email         TEXT NOT NULL,
  full_name     TEXT,
  role          user_role NOT NULL DEFAULT 'client',
  firm_id       UUID, -- NULL for clients (linked to a firm via conversation)
  avatar_url    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Automatically create profile on user signup
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  INSERT INTO profiles (id, email, full_name, role)
  VALUES (
    NEW.id,
    NEW.email,
    NEW.raw_user_meta_data->>'full_name',
    COALESCE((NEW.raw_user_meta_data->>'role')::user_role, 'client')
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION handle_new_user();

-- ============================================================
-- FIRMS TABLE
-- Represents a law firm or professional services firm
-- ============================================================

CREATE TABLE firms (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name                  TEXT NOT NULL,
  slug                  TEXT UNIQUE NOT NULL,
  -- Automation settings
  confidence_threshold  FLOAT NOT NULL DEFAULT 0.75, -- 0-1, above = auto-send
  approval_mode         BOOLEAN NOT NULL DEFAULT FALSE, -- TRUE = hold for review
  approval_window_secs  INTEGER NOT NULL DEFAULT 20,   -- seconds to hold before auto-send
  auto_send_enabled     BOOLEAN NOT NULL DEFAULT TRUE,
  -- Metrics config
  avg_manual_response_mins INTEGER NOT NULL DEFAULT 5, -- for time-saved estimator
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Link firm_users to a firm
ALTER TABLE profiles ADD CONSTRAINT fk_profiles_firm
  FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE SET NULL;

-- ============================================================
-- CONVERSATIONS TABLE
-- One conversation = one client's ongoing thread with the firm
-- ============================================================

CREATE TABLE conversations (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  firm_id         UUID NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  client_id       UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  status          conversation_status NOT NULL DEFAULT 'active',
  subject         TEXT,
  -- Escalation tracking
  escalated_to    UUID[] DEFAULT '{}', -- array of firm_user profile IDs
  escalated_at    TIMESTAMPTZ,
  taken_over_by   UUID REFERENCES profiles(id),
  taken_over_at   TIMESTAMPTZ,
  -- Automation tracking (for metrics)
  message_count         INTEGER NOT NULL DEFAULT 0,
  ai_handled_count      INTEGER NOT NULL DEFAULT 0,
  firm_handled_count    INTEGER NOT NULL DEFAULT 0,
  resolved_at     TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for firm dashboard queries
CREATE INDEX idx_conversations_firm_id ON conversations(firm_id);
CREATE INDEX idx_conversations_client_id ON conversations(client_id);
CREATE INDEX idx_conversations_status ON conversations(status);

-- ============================================================
-- MESSAGES TABLE
-- Individual messages within a conversation
-- ============================================================

CREATE TABLE messages (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  conversation_id   UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id         UUID REFERENCES profiles(id), -- NULL for AI messages
  sender_type       message_sender NOT NULL,
  content           TEXT NOT NULL,
  -- AI metadata (populated when sender_type = 'ai')
  confidence_score  FLOAT,             -- 0.0 to 1.0
  is_flagged        BOOLEAN DEFAULT FALSE,
  flag_reason       TEXT,              -- which keyword triggered, or "low_confidence"
  source_type       TEXT,              -- 'preset_qa' | 'document' | 'llm_generated'
  source_id         UUID,              -- ID of the Q&A or document used
  -- Approval flow
  status            message_status NOT NULL DEFAULT 'sent',
  approval_deadline TIMESTAMPTZ,       -- when approval window expires
  approved_by       UUID REFERENCES profiles(id),
  approved_at       TIMESTAMPTZ,
  edited_content    TEXT,              -- if firm edited before sending
  -- Token/cost tracking
  prompt_tokens     INTEGER,
  completion_tokens INTEGER,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_messages_conversation_id ON messages(conversation_id);
CREATE INDEX idx_messages_status ON messages(status);
CREATE INDEX idx_messages_is_flagged ON messages(is_flagged);
CREATE INDEX idx_messages_created_at ON messages(created_at);

-- ============================================================
-- PRESET Q&A TABLE
-- Firm-curated question/answer pairs for high-confidence responses
-- ============================================================

CREATE TABLE preset_qa (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  firm_id     UUID NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  question    TEXT NOT NULL,
  answer      TEXT NOT NULL,
  category    TEXT,                   -- e.g., "billing", "appointments"
  tags        TEXT[] DEFAULT '{}',
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  use_count   INTEGER NOT NULL DEFAULT 0, -- track how often this is matched
  created_by  UUID REFERENCES profiles(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- GIN index for full-text search across Q&A
CREATE INDEX idx_preset_qa_firm_id ON preset_qa(firm_id);
CREATE INDEX idx_preset_qa_search ON preset_qa USING GIN(
  to_tsvector('english', question || ' ' || answer)
);

-- ============================================================
-- DOCUMENTS TABLE
-- Uploaded firm documents parsed and stored for AI context
-- ============================================================

CREATE TABLE documents (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  firm_id         UUID NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  file_path       TEXT NOT NULL,      -- Supabase Storage path
  file_type       TEXT NOT NULL,      -- 'pdf' | 'docx' | 'txt'
  file_size_bytes INTEGER,
  extracted_text  TEXT,               -- parsed text content for AI search
  chunk_count     INTEGER DEFAULT 0,  -- number of text chunks created
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  uploaded_by     UUID REFERENCES profiles(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_documents_firm_id ON documents(firm_id);
-- Full-text index on extracted text for document search
CREATE INDEX idx_documents_text_search ON documents USING GIN(
  to_tsvector('english', COALESCE(extracted_text, ''))
);

-- ============================================================
-- DOCUMENT CHUNKS TABLE
-- Chunked document text for more precise retrieval
-- ============================================================

CREATE TABLE document_chunks (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  document_id   UUID NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  firm_id       UUID NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  chunk_index   INTEGER NOT NULL,
  content       TEXT NOT NULL,
  char_start    INTEGER,
  char_end      INTEGER,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_chunks_document_id ON document_chunks(document_id);
CREATE INDEX idx_chunks_firm_id ON document_chunks(firm_id);
CREATE INDEX idx_chunks_text_search ON document_chunks USING GIN(
  to_tsvector('english', content)
);

-- ============================================================
-- FLAG KEYWORDS TABLE
-- Keywords that trigger escalation or review
-- ============================================================

CREATE TABLE flag_keywords (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  firm_id     UUID NOT NULL REFERENCES firms(id) ON DELETE CASCADE,
  keyword     TEXT NOT NULL,
  severity    keyword_severity NOT NULL DEFAULT 'medium',
  description TEXT,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_by  UUID REFERENCES profiles(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(firm_id, keyword)
);

CREATE INDEX idx_keywords_firm_id ON flag_keywords(firm_id);

-- ============================================================
-- ROW LEVEL SECURITY (RLS)
-- ============================================================

ALTER TABLE profiles       ENABLE ROW LEVEL SECURITY;
ALTER TABLE firms          ENABLE ROW LEVEL SECURITY;
ALTER TABLE conversations  ENABLE ROW LEVEL SECURITY;
ALTER TABLE messages       ENABLE ROW LEVEL SECURITY;
ALTER TABLE preset_qa      ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents      ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE flag_keywords  ENABLE ROW LEVEL SECURITY;

-- Helper function: get caller's role
CREATE OR REPLACE FUNCTION get_user_role()
RETURNS user_role LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT role FROM profiles WHERE id = auth.uid()
$$;

-- Helper function: get caller's firm_id
CREATE OR REPLACE FUNCTION get_user_firm_id()
RETURNS UUID LANGUAGE sql SECURITY DEFINER STABLE AS $$
  SELECT firm_id FROM profiles WHERE id = auth.uid()
$$;

-- Profiles: users can read/update their own; firm_users can see clients in their firm
CREATE POLICY "profiles_self_access" ON profiles
  FOR ALL USING (id = auth.uid());

-- Firms: firm_users can see their own firm
CREATE POLICY "firms_firm_user_access" ON firms
  FOR ALL USING (id = get_user_firm_id());

-- Conversations: clients see their own; firm_users see their firm's
CREATE POLICY "conversations_client_access" ON conversations
  FOR SELECT USING (client_id = auth.uid());

CREATE POLICY "conversations_firm_access" ON conversations
  FOR ALL USING (
    firm_id = get_user_firm_id() AND get_user_role() = 'firm_user'
  );

-- Messages: accessible if you have access to the conversation
CREATE POLICY "messages_access" ON messages
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM conversations c WHERE c.id = conversation_id
      AND (c.client_id = auth.uid() OR (c.firm_id = get_user_firm_id() AND get_user_role() = 'firm_user'))
    )
  );

CREATE POLICY "messages_firm_write" ON messages
  FOR ALL USING (
    get_user_role() = 'firm_user' AND
    EXISTS (SELECT 1 FROM conversations c WHERE c.id = conversation_id AND c.firm_id = get_user_firm_id())
  );

-- Preset Q&A: firm_users manage; this is read-only for system
CREATE POLICY "qa_firm_access" ON preset_qa
  FOR ALL USING (firm_id = get_user_firm_id() AND get_user_role() = 'firm_user');

-- Documents: firm_users manage
CREATE POLICY "docs_firm_access" ON documents
  FOR ALL USING (firm_id = get_user_firm_id() AND get_user_role() = 'firm_user');

CREATE POLICY "chunks_firm_access" ON document_chunks
  FOR ALL USING (firm_id = get_user_firm_id() AND get_user_role() = 'firm_user');

-- Keywords: firm_users manage
CREATE POLICY "keywords_firm_access" ON flag_keywords
  FOR ALL USING (firm_id = get_user_firm_id() AND get_user_role() = 'firm_user');

-- ============================================================
-- UPDATED_AT TRIGGER (auto-update timestamps)
-- ============================================================

CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_profiles_updated_at     BEFORE UPDATE ON profiles     FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_firms_updated_at        BEFORE UPDATE ON firms        FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_conversations_updated_at BEFORE UPDATE ON conversations FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_messages_updated_at     BEFORE UPDATE ON messages     FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_qa_updated_at           BEFORE UPDATE ON preset_qa    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_documents_updated_at    BEFORE UPDATE ON documents    FOR EACH ROW EXECUTE FUNCTION update_updated_at();
CREATE TRIGGER trg_keywords_updated_at     BEFORE UPDATE ON flag_keywords FOR EACH ROW EXECUTE FUNCTION update_updated_at();
