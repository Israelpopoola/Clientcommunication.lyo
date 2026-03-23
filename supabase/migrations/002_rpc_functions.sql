-- ============================================================
-- Supabase RPC Functions
-- Run this in your Supabase SQL editor AFTER 001_initial_schema.sql
-- ============================================================

-- ── 1. Full-text search on document chunks ─────────────────

CREATE OR REPLACE FUNCTION search_document_chunks(
  p_firm_id UUID,
  p_query   TEXT,
  p_limit   INT DEFAULT 5
)
RETURNS TABLE(
  chunk_id    UUID,
  document_id UUID,
  content     TEXT,
  rank        FLOAT
)
LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT
    dc.id          AS chunk_id,
    dc.document_id,
    dc.content,
    ts_rank(to_tsvector('english', dc.content), to_tsquery('english', p_query))::FLOAT AS rank
  FROM document_chunks dc
  JOIN documents d ON d.id = dc.document_id
  WHERE
    dc.firm_id = p_firm_id
    AND d.is_active = TRUE
    AND to_tsvector('english', dc.content) @@ to_tsquery('english', p_query)
  ORDER BY rank DESC
  LIMIT p_limit;
END;
$$;

-- ── 2. Increment Q&A use count ─────────────────────────────

CREATE OR REPLACE FUNCTION increment_qa_use_count(qa_ids UUID[])
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  UPDATE preset_qa
  SET use_count = use_count + 1
  WHERE id = ANY(qa_ids);
END;
$$;

-- ── 3. Increment conversation AI handled count ─────────────

CREATE OR REPLACE FUNCTION increment_ai_handled_count(p_conversation_id UUID)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  UPDATE conversations
  SET ai_handled_count = ai_handled_count + 1
  WHERE id = p_conversation_id;
END;
$$;

-- ── 4. Firm message statistics (for metrics) ───────────────

CREATE OR REPLACE FUNCTION get_firm_message_stats(
  p_firm_id UUID,
  p_since   TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE(
  total_messages BIGINT,
  ai_messages    BIGINT,
  firm_messages  BIGINT,
  avg_confidence FLOAT,
  flagged_count  BIGINT
)
LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT
    COUNT(*)                                       AS total_messages,
    COUNT(*) FILTER (WHERE m.sender_type = 'ai')   AS ai_messages,
    COUNT(*) FILTER (WHERE m.sender_type = 'firm_user') AS firm_messages,
    AVG(m.confidence_score) FILTER (WHERE m.sender_type = 'ai') AS avg_confidence,
    COUNT(*) FILTER (WHERE m.is_flagged = TRUE)    AS flagged_count
  FROM messages m
  JOIN conversations c ON c.id = m.conversation_id
  WHERE
    c.firm_id = p_firm_id
    AND m.status IN ('sent', 'edited_sent')
    AND (p_since IS NULL OR m.created_at >= p_since);
END;
$$;

-- ── 5. Get firm flagged messages (for metrics) ─────────────

CREATE OR REPLACE FUNCTION get_firm_flagged_messages(
  p_firm_id UUID,
  p_since   TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE(
  id          UUID,
  flag_reason TEXT,
  created_at  TIMESTAMPTZ
)
LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT m.id, m.flag_reason, m.created_at
  FROM messages m
  JOIN conversations c ON c.id = m.conversation_id
  WHERE
    c.firm_id = p_firm_id
    AND m.is_flagged = TRUE
    AND (p_since IS NULL OR m.created_at >= p_since)
  ORDER BY m.created_at DESC;
END;
$$;

-- ── 6. Storage bucket policy ───────────────────────────────
-- Run this to create the documents storage bucket with proper policies

INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', FALSE)
ON CONFLICT DO NOTHING;

-- Allow firm_users to upload documents
CREATE POLICY "firm_users_upload_docs" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'documents'
    AND (SELECT role FROM profiles WHERE id = auth.uid()) = 'firm_user'
  );

-- Allow firm_users to read their firm's documents
CREATE POLICY "firm_users_read_docs" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'documents'
    AND (SELECT role FROM profiles WHERE id = auth.uid()) = 'firm_user'
  );

-- Service role can always access (for server-side processing)
CREATE POLICY "service_role_docs" ON storage.objects
  FOR ALL TO service_role
  USING (bucket_id = 'documents');
