/**
 * lib/automation/rag.ts
 *
 * Vector-based RAG (Retrieval-Augmented Generation) utilities.
 * Generates OpenAI text-embedding-ada-002 embeddings and performs
 * pgvector cosine similarity search via match_document_chunks().
 */

import { supabaseAdmin } from '@/lib/supabase/admin';
import type { SearchResult } from '@/types';

// ---- Embedding -------------------------------------------

/**
 * Calls the OpenAI Embeddings API (text-embedding-ada-002) and returns
 * a 1536-dimensional float array for the given text.
 *
 * Input is truncated to 8191 characters (~6000 tokens) — the ada-002 limit.
 */
export async function embedText(text: string): Promise<number[]> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error('Missing OPENAI_API_KEY env var');

  const response = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'text-embedding-ada-002',
      input: text.slice(0, 8191),
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`OpenAI Embeddings error: ${response.status} ${err}`);
  }

  const json = await response.json();
  return json.data[0].embedding as number[];
}

// ---- Vector Search ----------------------------------------

/**
 * Searches document_chunks by cosine similarity using pgvector.
 * Calls the match_document_chunks() Postgres RPC function.
 *
 * Returns SearchResult[] including sourceLabel for IRS / firm documents.
 *
 * @param firmId         - Firm to search within
 * @param query          - Client's raw message (will be embedded)
 * @param matchCount     - Max results to return
 * @param matchThreshold - Minimum cosine similarity score (0–1)
 */
export async function searchByVector(
  firmId: string,
  query: string,
  matchCount: number,
  matchThreshold: number
): Promise<SearchResult[]> {
  if (!query.trim()) return [];

  let embedding: number[];
  try {
    embedding = await embedText(query);
  } catch (err) {
    console.error('[rag] Embedding generation failed, falling back to text search:', err);
    return [];
  }

  const { data, error } = await supabaseAdmin.rpc('match_document_chunks', {
    query_embedding: embedding,
    match_threshold: matchThreshold,
    match_count: matchCount,
    match_firm_id: firmId,
  });

  if (error) {
    console.error('[rag] match_document_chunks error:', error.message);
    return [];
  }

  return (data ?? []).map((row: any) => ({
    type: 'document_chunk' as const,
    id: row.id,
    content: row.content,
    similarity: row.similarity,
    sourceId: row.document_id ?? row.id,
    sourceLabel: row.source_label ?? undefined,
  }));
}
