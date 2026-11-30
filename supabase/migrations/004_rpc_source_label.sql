-- ============================================================
-- Migration 004: Add source_label to search_document_chunks
-- Adds source_label to the return set so full-text document
-- search results can carry their citation label through to Leo.
-- All original filters preserved exactly.
-- ============================================================

ALTER TABLE document_chunks ADD COLUMN IF NOT EXISTS source_label TEXT;

-- Return type changes, so the old signature must be dropped first.
DROP FUNCTION IF EXISTS search_document_chunks(UUID, TEXT, INT);

CREATE OR REPLACE FUNCTION search_document_chunks(
  p_firm_id UUID,
  p_query   TEXT,
  p_limit   INT DEFAULT 5
)
RETURNS TABLE(
  chunk_id     UUID,
  document_id  UUID,
  content      TEXT,
  rank         FLOAT,
  source_label TEXT
)
LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  RETURN QUERY
  SELECT
    dc.id          AS chunk_id,
    dc.document_id,
    dc.content,
    ts_rank(to_tsvector('english', dc.content), to_tsquery('english', p_query))::FLOAT AS rank,
    dc.source_label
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
