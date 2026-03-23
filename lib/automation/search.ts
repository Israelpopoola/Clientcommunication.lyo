/**
 * lib/automation/search.ts
 *
 * Retrieval engine for the AI pipeline.
 *
 * Search order (priority):
 *   1. Preset Q&A — firm-curated, highest reliability
 *   2. Document chunks — uploaded documents
 *
 * Uses Postgres full-text search (tsvector) via Supabase.
 * Can be upgraded to vector embeddings (pgvector) later by replacing
 * the search functions below while keeping the same interface.
 */

import { supabaseAdmin } from '@/lib/supabase/admin';
import { searchByVector } from '@/lib/automation/rag';
import type { SearchResult } from '@/types';

// ---- Config -----------------------------------------------

const MAX_QA_RESULTS  = parseInt(process.env.SEARCH_MAX_QA_RESULTS  ?? '3');
const MAX_DOC_RESULTS = parseInt(process.env.SEARCH_MAX_DOC_RESULTS ?? '3');

// Minimum similarity to include a result
const MIN_QA_SIMILARITY  = parseFloat(process.env.SEARCH_MIN_QA_SIM  ?? '0.1');
const MIN_DOC_SIMILARITY = parseFloat(process.env.SEARCH_MIN_DOC_SIM ?? '0.1');

// ---- Helpers ----------------------------------------------

/**
 * Converts a user message into a Postgres tsquery-compatible string.
 * Strips punctuation and joins meaningful words with ' & '.
 */
function toTsQuery(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
    .map((w) => `${w}:*`) // prefix matching
    .join(' | ');          // OR search for broader recall
}

/**
 * Rough normalised TF-IDF-like similarity using ts_rank score.
 * Postgres ts_rank returns values roughly 0.0–1.0, but can exceed 1.
 * We clamp it.
 */
function normaliseTsRank(rank: number): number {
  return Math.min(rank, 1.0);
}

// ---- Q&A Search -------------------------------------------

/**
 * Searches preset Q&A pairs for the given firm using full-text search.
 * Increments use_count for matched Q&A entries.
 *
 * @param firmId - The firm to search within
 * @param query  - The client's message
 */
export async function searchPresetQA(
  firmId: string,
  query: string,
  firmName: string = ''
): Promise<SearchResult[]> {
  if (!query.trim()) return [];

  const tsQuery = toTsQuery(query);

  const { data, error } = await supabaseAdmin
    .from('preset_qa')
    .select('id, question, answer, ts_rank(to_tsvector(\'english\', question || \' \' || answer), to_tsquery(\'english\', $1)) as rank')
    .eq('firm_id', firmId)
    .eq('is_active', true)
    // Postgres filter: only rows where the document matches
    .filter(
      `to_tsvector('english', question || ' ' || answer)`,
      'is not',
      null
    )
    .order('rank', { ascending: false })
    .limit(MAX_QA_RESULTS);

  // Fallback: use ilike search if tsquery fails or returns nothing
  if (error || !data || data.length === 0) {
    return searchPresetQAFallback(firmId, query, firmName);
  }

  return data
    .filter((row: any) => row.rank >= MIN_QA_SIMILARITY)
    .map((row: any) => ({
      type: 'preset_qa',
      id: row.id,
      content: `Q: ${row.question}\nA: ${row.answer}`,
      similarity: normaliseTsRank(row.rank),
      sourceId: row.id,
      sourceLabel: row.category
        ? `${firmName} knowledge base — ${row.category}`
        : `${firmName} knowledge base`,
    }));
}

/**
 * Fallback Q&A search using ILIKE when full-text search yields no results.
 */
async function searchPresetQAFallback(
  firmId: string,
  query: string,
  firmName: string = ''
): Promise<SearchResult[]> {
  const keywords = query.split(/\s+/).filter((w) => w.length > 3);
  if (keywords.length === 0) return [];

  const { data, error } = await supabaseAdmin
    .from('preset_qa')
    .select('id, question, answer, category')
    .eq('firm_id', firmId)
    .eq('is_active', true)
    .ilike('question', `%${keywords[0]}%`) // Match on first keyword
    .limit(MAX_QA_RESULTS);

  if (error || !data) return [];

  return data.map((row: any) => ({
    type: 'preset_qa',
    id: row.id,
    content: `Q: ${row.question}\nA: ${row.answer}`,
    similarity: 0.4, // Moderate confidence for fuzzy match
    sourceId: row.id,
    sourceLabel: row.category
      ? `${firmName} knowledge base — ${row.category}`
      : `${firmName} knowledge base`,
  }));
}

// ---- Document Search --------------------------------------

/**
 * Searches uploaded document chunks for the given firm.
 *
 * @param firmId - The firm to search within
 * @param query  - The client's message
 */
export async function searchDocuments(
  firmId: string,
  query: string
): Promise<SearchResult[]> {
  if (!query.trim()) return [];

  const tsQuery = toTsQuery(query);

  // Use RPC for ranked full-text search on chunks
  const { data, error } = await supabaseAdmin.rpc('search_document_chunks', {
    p_firm_id: firmId,
    p_query: tsQuery,
    p_limit: MAX_DOC_RESULTS,
  });

  if (error || !data || data.length === 0) {
    return searchDocumentsFallback(firmId, query);
  }

  return data
    .filter((row: any) => row.rank >= MIN_DOC_SIMILARITY)
    .map((row: any) => ({
      type: 'document_chunk',
      id: row.chunk_id,
      content: row.content,
      similarity: normaliseTsRank(row.rank),
      sourceId: row.document_id,
      sourceLabel: row.source_label ?? undefined,
    }));
}

/**
 * Fallback document search using ILIKE.
 */
async function searchDocumentsFallback(
  firmId: string,
  query: string
): Promise<SearchResult[]> {
  const keywords = query.split(/\s+/).filter((w) => w.length > 3);
  if (keywords.length === 0) return [];

  const { data, error } = await supabaseAdmin
    .from('document_chunks')
    .select('id, document_id, content, source_label')
    .eq('firm_id', firmId)
    .ilike('content', `%${keywords[0]}%`)
    .limit(MAX_DOC_RESULTS);

  if (error || !data) return [];

  return data.map((row: any) => ({
    type: 'document_chunk',
    id: row.id,
    content: row.content,
    similarity: 0.35,
    sourceId: row.document_id,
    sourceLabel: row.source_label ?? undefined,
  }));
}

// ---- Combined Search --------------------------------------

export interface KnowledgeBaseOptions {
  /** RAG vector search match count (default: 5) */
  ragMatchCount?: number;
  /** RAG cosine similarity threshold (default: 0.7) */
  ragThreshold?: number;
  /** Firm name used to build Q&A source labels */
  firmName?: string;
}

/**
 * Runs Q&A search, document full-text search, and vector RAG search in
 * parallel. Merges and deduplicates results by chunk ID, sorted by
 * similarity descending. Vector results include sourceLabel for citations.
 *
 * @param firmId  - Firm to search
 * @param query   - Client's message text
 * @param options - RAG tuning parameters
 */
export async function searchKnowledgeBase(
  firmId: string,
  query: string,
  options: KnowledgeBaseOptions = {}
): Promise<SearchResult[]> {
  const { ragMatchCount = 5, ragThreshold = 0.7, firmName = '' } = options;

  const [qaResults, docResults, vectorResults] = await Promise.all([
    searchPresetQA(firmId, query, firmName),
    searchDocuments(firmId, query),
    searchByVector(firmId, query, ragMatchCount, ragThreshold),
  ]);

  // Merge, deduplicate by id, sort by similarity descending
  const seen = new Set<string>();
  const combined: SearchResult[] = [];
  for (const result of [...qaResults, ...vectorResults, ...docResults]) {
    if (!seen.has(result.id)) {
      seen.add(result.id);
      combined.push(result);
    }
  }
  combined.sort((a, b) => b.similarity - a.similarity);

  // Increment use_count for matched Q&A entries (fire and forget)
  const qaIds = qaResults.map((r) => r.id);
  if (qaIds.length > 0) {
    supabaseAdmin.rpc('increment_qa_use_count', { qa_ids: qaIds }).then(
      () => {},
      (err: Error) => console.error('[search] Failed to increment qa use_count:', err)
    );
  }

  return combined;
}
