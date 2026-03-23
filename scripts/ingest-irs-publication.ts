/**
 * scripts/ingest-irs-publication.ts
 *
 * Fetches an IRS publication HTML page from a URL, strips navigation/chrome
 * to plain text, chunks it, generates embeddings, and loads into document_chunks.
 *
 * Usage:
 *   npx tsx scripts/ingest-irs-publication.ts <url> "<label>" [firm_id]
 *
 * Run all four current publications:
 *
 *   npx tsx scripts/ingest-irs-publication.ts \
 *     https://www.irs.gov/publications/p17 "IRS Publication 17"
 *
 *   npx tsx scripts/ingest-irs-publication.ts \
 *     https://www.irs.gov/publications/p334 \
 *     "IRS Publication 334 - Small Business Tax Guide"
 *
 *   npx tsx scripts/ingest-irs-publication.ts \
 *     https://www.irs.gov/publications/p463 \
 *     "IRS Publication 463 - Travel and Car Expenses"
 *
 *   npx tsx scripts/ingest-irs-publication.ts \
 *     https://www.irs.gov/publications/p587 \
 *     "IRS Publication 587 - Home Office Deduction"
 *
 * Note: Publication 535 has been discontinued by the IRS.
 *
 * Requirements:
 *   - OPENAI_API_KEY, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY in .env.local
 *   - npx tsx available (install once: npm i -D tsx)
 */

import * as fs from 'fs';
import * as path from 'path';
import * as readline from 'readline';
import { createClient } from '@supabase/supabase-js';
import { htmlToText } from '../lib/utils/html-to-text';

// ── Load .env.local ───────────────────────────────────────

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
    if (key && !process.env[key]) process.env[key] = val;
  }
}
loadEnvLocal();

// ── Constants ─────────────────────────────────────────────

const CHARS_PER_TOKEN = 4;
const CHUNK_TOKENS   = 500;
const OVERLAP_TOKENS = 50;
const CHUNK_CHARS    = CHUNK_TOKENS   * CHARS_PER_TOKEN; // 2000
const OVERLAP_CHARS  = OVERLAP_TOKENS * CHARS_PER_TOKEN; // 200
const BATCH_SIZE     = 10;

const DEFAULT_FIRM_ID = 'a1b2c3d4-0000-0000-0000-000000000001';

// ── Chunking ──────────────────────────────────────────────

function chunkText(text: string): { content: string; charStart: number; charEnd: number }[] {
  const chunks: { content: string; charStart: number; charEnd: number }[] = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + CHUNK_CHARS, text.length);
    const content = text.slice(start, end).trim();
    if (content.length > 20) chunks.push({ content, charStart: start, charEnd: end });
    if (end >= text.length) break;
    start = end - OVERLAP_CHARS;
  }
  return chunks;
}

// ── Embedding ─────────────────────────────────────────────

async function embedText(text: string): Promise<number[]> {
  const response = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY!}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model: 'text-embedding-ada-002', input: text.slice(0, 8191) }),
  });
  if (!response.ok) throw new Error(`Embeddings API ${response.status}: ${await response.text()}`);
  const json = await response.json();
  return json.data[0].embedding;
}

function sleep(ms: number) { return new Promise((r) => setTimeout(r, ms)); }

// ── Main ──────────────────────────────────────────────────

async function main() {
  const [, , urlArg, labelArg, firmIdArg] = process.argv;

  if (!urlArg || !labelArg) {
    console.error('Usage: npx tsx scripts/ingest-irs-publication.ts <url> "<label>" [firm_id]');
    console.error('');
    console.error('Examples:');
    console.error('  npx tsx scripts/ingest-irs-publication.ts \\');
    console.error('    https://www.irs.gov/publications/p17 "IRS Publication 17"');
    console.error('');
    console.error('  npx tsx scripts/ingest-irs-publication.ts \\');
    console.error('    https://www.irs.gov/publications/p334 \\');
    console.error('    "IRS Publication 334 - Small Business Tax Guide"');
    console.error('');
    console.error('  npx tsx scripts/ingest-irs-publication.ts \\');
    console.error('    https://www.irs.gov/publications/p463 \\');
    console.error('    "IRS Publication 463 - Travel and Car Expenses"');
    console.error('');
    console.error('  npx tsx scripts/ingest-irs-publication.ts \\');
    console.error('    https://www.irs.gov/publications/p587 \\');
    console.error('    "IRS Publication 587 - Home Office Deduction"');
    process.exit(1);
  }

  const url    = urlArg.trim();
  const label  = labelArg.trim();
  const firmId = (firmIdArg ?? DEFAULT_FIRM_ID).trim();

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY || !process.env.OPENAI_API_KEY) {
    console.error('Missing env vars: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OPENAI_API_KEY');
    process.exit(1);
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  console.log(`\n📰 Ingesting: ${label}`);
  console.log(`   URL:  ${url}`);
  console.log(`   Firm: ${firmId}\n`);

  // ── 1. Fetch HTML ────────────────────────────────────────
  process.stdout.write('Fetching HTML from IRS.gov... ');
  const htmlRes = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (compatible; LyoCC-ingestion/1.0)',
      'Accept': 'text/html',
    },
  });
  if (!htmlRes.ok) {
    console.error(`\nFetch failed: ${htmlRes.status} ${htmlRes.statusText}`);
    process.exit(1);
  }
  const html = await htmlRes.text();
  console.log(`done (${(html.length / 1024).toFixed(0)} KB)`);

  // ── 2. Strip to plain text ───────────────────────────────
  process.stdout.write('Stripping HTML to plain text... ');
  const plainText = htmlToText(html);
  if (plainText.length < 500) {
    console.error(`\nExtracted text too short (${plainText.length} chars) — page may have changed structure or blocked the request.`);
    process.exit(1);
  }
  console.log(`done (${(plainText.length / 1000).toFixed(0)}k chars)`);

  // ── 3. Chunk ─────────────────────────────────────────────
  const chunks = chunkText(plainText);
  console.log(`Chunked into ${chunks.length} pieces (~${CHUNK_TOKENS} tokens, ${OVERLAP_TOKENS} token overlap)`);

  // ── 4. Check for existing ingestion ─────────────────────
  const { data: existing } = await supabase
    .from('document_chunks')
    .select('id')
    .eq('firm_id', firmId)
    .eq('source_type', 'irs_publication')
    .eq('source_label', label)
    .limit(1);

  if (existing && existing.length > 0) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    await new Promise<void>((resolve) => {
      rl.question(`⚠️  "${label}" is already ingested. Delete and re-ingest? (y/N) `, (ans) => {
        rl.close();
        if (ans.toLowerCase() !== 'y') { console.log('Aborted.'); process.exit(0); }
        resolve();
      });
    });

    process.stdout.write('Deleting existing chunks... ');
    await supabase
      .from('document_chunks')
      .delete()
      .eq('firm_id', firmId)
      .eq('source_type', 'irs_publication')
      .eq('source_label', label);
    console.log('done');
  }

  // ── 5. Upsert document stub record ──────────────────────
  let documentId: string;
  const { data: existingDoc } = await supabase
    .from('documents')
    .select('id')
    .eq('firm_id', firmId)
    .eq('name', label)
    .single();

  if (existingDoc) {
    documentId = existingDoc.id;
  } else {
    const { data: newDoc, error: docErr } = await supabase
      .from('documents')
      .insert({
        firm_id: firmId,
        name: label,
        file_path: `irs_publications/${label.replace(/\s+/g, '_').toLowerCase()}.html`,
        file_type: 'html',
        file_size_bytes: html.length,
        is_active: true,
        chunk_count: chunks.length,
      })
      .select('id')
      .single();

    if (docErr || !newDoc) {
      console.error('Failed to create document record:', docErr?.message);
      process.exit(1);
    }
    documentId = newDoc.id;
  }

  // ── 6. Embed + insert chunks ─────────────────────────────
  let inserted = 0;
  let failed   = 0;

  for (let i = 0; i < chunks.length; i += BATCH_SIZE) {
    const batch = chunks.slice(i, i + BATCH_SIZE);
    const embedResults = await Promise.allSettled(batch.map((c) => embedText(c.content)));

    const rows: any[] = [];
    for (let j = 0; j < batch.length; j++) {
      const r = embedResults[j];
      if (r.status === 'rejected') {
        console.warn(`\n  ⚠ Chunk ${i + j} embed failed: ${r.reason}`);
        failed++;
        continue;
      }
      rows.push({
        document_id:  documentId,
        firm_id:      firmId,
        chunk_index:  i + j,
        content:      batch[j].content,
        char_start:   batch[j].charStart,
        char_end:     batch[j].charEnd,
        source_type:  'irs_publication',
        source_label: label,
        embedding:    r.value,
      });
    }

    if (rows.length > 0) {
      const { error: insertErr } = await supabase.from('document_chunks').insert(rows);
      if (insertErr) {
        console.error(`\n  ✗ Batch insert failed:`, insertErr.message);
        failed += rows.length;
      } else {
        inserted += rows.length;
      }
    }

    const pct = Math.round(((i + batch.length) / chunks.length) * 100);
    process.stdout.write(`\r  Embedding progress: ${pct}% (${inserted} inserted, ${failed} failed)   `);

    if (i + BATCH_SIZE < chunks.length) await sleep(200);
  }

  await supabase.from('documents').update({ chunk_count: inserted }).eq('id', documentId);

  console.log(`\n\n✅ Done! ${inserted} chunks embedded for "${label}"`);
  if (failed > 0) console.warn(`   ${failed} chunks failed — re-run to retry`);
  console.log(`\nLeo will now cite "${label}" when answering relevant questions.\n`);
}

main().catch((err) => {
  console.error('\n✗ Fatal error:', err.message);
  process.exit(1);
});
