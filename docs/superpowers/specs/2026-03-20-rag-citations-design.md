# RAG Citations — Specific Source Labels
**Date:** 2026-03-20
**Status:** Approved

## Problem

Leo cites all knowledge base results as "Sterling Tax Advisory knowledge base" regardless of the actual source. This happens because:

1. `SOURCE_CITATION` in `lib/ai/index.ts` has "Sterling Tax Advisory" hardcoded — it never uses the real firm name.
2. `searchDocuments()` in `lib/automation/search.ts` (full-text path) doesn't map `source_label` from RPC results — the label is silently dropped. The underlying `search_document_chunks` SQL function also doesn't return `source_label` in its `RETURNS TABLE`.
3. `searchPresetQA()` in `lib/automation/search.ts` doesn't select or map `category`, so Q&A citations have no entry-level label.

Note: the vector search path (`searchByVector` in `rag.ts`) already maps `source_label` correctly via the separate `match_document_chunks` RPC which already returns it. The context block in both providers already includes `sourceLabel` when present. Only the full-text document path and Q&A are broken.

## Design

### Approach
Targeted fix using existing data. One SQL function update (migration), no new table columns.

- The `document_chunks` table already has `source_label` — just not returned by the full-text RPC.
- The `preset_qa` table already has `category` (editable in the dashboard knowledge base UI).
- The `firm.name` is already available in the pipeline.

### Citation format by source type

| Source | Citation |
|---|---|
| IRS publication chunk (vector) | `Source: IRS Publication 17` |
| IRS publication chunk (full-text) | `Source: IRS Publication 17` ← currently broken, fixed by this spec |
| Firm document chunk | `Source: [file_name]` |
| Preset Q&A with category | `Source: Sterling Tax Advisory knowledge base — Home Office Deductions` |
| Preset Q&A without category | `Source: Sterling Tax Advisory knowledge base` |
| Client-uploaded document | `Source: [file_name]` (already works via documentContext) |

"Sterling Tax Advisory" is replaced with `firm.name` dynamically in all cases.

---

## Changes

### 0. New migration: `supabase/migrations/004_rpc_source_label.sql`

The existing `search_document_chunks` function returns `chunk_id, document_id, content, rank`. `source_label` must be added. The exact original WHERE clause and all filters must be preserved (`dc.firm_id`, `d.is_active`, and the full-text `@@` filter).

```sql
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
```

This migration must be applied to Supabase (SQL editor or CLI) before deployment.

---

### 1. `lib/ai/index.ts`

**Add `firmName` as optional to `AIGenerateOptions`** (optional with internal fallback to avoid breaking any future callers):
```ts
firmName?: string;
```

**Replace `SOURCE_CITATION` constant with a function:**
```ts
function sourceCitationInstruction(firmName: string): string {
  return `When answering using information from the RELEVANT KNOWLEDGE section, always end your response with a brief source line using the source label exactly as it appears in the context block — for example:
Source: IRS Publication 17
Source: ${firmName} knowledge base — Home Office Deductions
If the answer comes from the client's own uploaded document, say: Source: [filename]
Echo the source label as given — do not reformat or reconstruct it.
If you used multiple sources, list each on its own line.
Never fabricate a source. If no specific source applies, omit the source line entirely.`;
}
```

Both `OpenAIProvider.generate()` and `AnthropicProvider.generate()` replace the `SOURCE_CITATION` reference with `sourceCitationInstruction(firmName ?? '')`.

---

### 2. `lib/automation/decision.ts`

Two call sites must be updated:

**a) Pass `firm.name` to `searchKnowledgeBase()`:**
```ts
const searchResults: SearchResult[] = await searchKnowledgeBase(firmId, clientMessage, {
  ragMatchCount: RAG_MATCH_COUNT,
  ragThreshold: RAG_THRESHOLD,
  firmName: firm.name,    // ← add this
});
```

**b) Pass `firm.name` to `provider.generate()`:**
```ts
const providerResult = await provider.generate({
  userMessage: clientMessage,
  firmContext,
  firmName: firm.name,   // ← add this
  searchResults,
  history,
  documentContext,
});
```

---

### 3. `lib/automation/search.ts`

**`KnowledgeBaseOptions` interface — add optional `firmName`:**
```ts
firmName?: string;
```

**`searchKnowledgeBase()` — destructure `firmName`, pass to Q&A functions:**
```ts
const { ragMatchCount = 5, ragThreshold = 0.7, firmName = '' } = options;

const [qaResults, docResults, vectorResults] = await Promise.all([
  searchPresetQA(firmId, query, firmName),          // ← pass firmName
  searchDocuments(firmId, query),
  searchByVector(firmId, query, ragMatchCount, ragThreshold),
]);
```

**`searchPresetQA(firmId, query, firmName)` — add `firmName` param, add `category` to select, map `sourceLabel`:**

Updated select string (add `category` after `answer`):
```ts
.select('id, question, answer, category, ts_rank(to_tsvector(\'english\', question || \' \' || answer), to_tsquery(\'english\', $1)) as rank')
```

Updated result map (add `sourceLabel`):
```ts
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
```

**`searchPresetQAFallback(firmId, query, firmName)` — same treatment:**

Updated select (add `category`):
```ts
.select('id, question, answer, category')
```

Updated map (add `sourceLabel`):
```ts
.map((row: any) => ({
  type: 'preset_qa',
  id: row.id,
  content: `Q: ${row.question}\nA: ${row.answer}`,
  similarity: 0.4,
  sourceId: row.id,
  sourceLabel: row.category
    ? `${firmName} knowledge base — ${row.category}`
    : `${firmName} knowledge base`,
}));
```

**`searchDocuments()` — map `source_label` from RPC result (works after migration 004):**
```ts
.map((row: any) => ({
  type: 'document_chunk',
  id: row.chunk_id,
  content: row.content,
  similarity: normaliseTsRank(row.rank),
  sourceId: row.document_id,
  sourceLabel: row.source_label ?? undefined,   // ← add this
}));
```

**`searchDocumentsFallback()` — add `source_label` to direct query:**
```ts
// Updated select:
.select('id, document_id, content, source_label')

// Updated map (add sourceLabel):
sourceLabel: row.source_label ?? undefined,
```

---

## Files Changed

| File | Change |
|---|---|
| `supabase/migrations/004_rpc_source_label.sql` | New — adds `source_label` to `search_document_chunks` return set, all original filters preserved |
| `lib/ai/index.ts` | `firmName?: string` in options, dynamic citation instruction function replacing hardcoded constant |
| `lib/automation/decision.ts` | Pass `firm.name` to both `searchKnowledgeBase()` and `provider.generate()` |
| `lib/automation/search.ts` | `source_label` on both document paths; `category` → `sourceLabel` on both Q&A paths; `firmName` threaded through |

## Files NOT Changed

- `lib/automation/rag.ts` — already correct
- `app/dashboard/knowledge/page.tsx` — `category` field already exists and is editable
- No table schema changes — only an RPC function update
