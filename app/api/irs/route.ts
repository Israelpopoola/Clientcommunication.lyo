/**
 * app/api/irs/route.ts
 *
 * GET    — List IRS publications ingested for this firm
 * POST   — Ingest a new IRS publication HTML (multipart: file + label + optional url)
 * PATCH  — Edit a publication's label and/or url (JSON: source_label, new_label?, url?)
 * DELETE — Remove a publication by source_label
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { embedText } from '@/lib/automation/rag';
import { htmlToText } from '@/lib/utils/html-to-text';

// ── Config ────────────────────────────────────────────────

const CHARS_PER_TOKEN = 4;
const CHUNK_CHARS = 500 * CHARS_PER_TOKEN;   // 2000
const OVERLAP_CHARS = 50 * CHARS_PER_TOKEN;  // 200

// ── Helpers ───────────────────────────────────────────────

function chunkText(text: string) {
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

// ── GET — list IRS publications ───────────────────────────

export async function GET(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  // Aggregate by source_label — one row per publication
  const { data, error } = await supabaseAdmin
    .from('document_chunks')
    .select('source_label, created_at')
    .eq('firm_id', ctx.firmId)
    .eq('source_type', 'irs_publication')
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });

  // Group by label client-side
  const map: Record<string, { source_label: string; chunk_count: number; ingested_at: string }> = {};
  for (const row of data ?? []) {
    if (!map[row.source_label]) {
      map[row.source_label] = { source_label: row.source_label, chunk_count: 0, ingested_at: row.created_at };
    }
    map[row.source_label].chunk_count++;
  }

  // Fetch source_url for each label from documents table
  const labels = Object.keys(map);
  if (labels.length > 0) {
    const { data: docData } = await supabaseAdmin
      .from('documents')
      .select('name, source_url')
      .eq('firm_id', ctx.firmId)
      .in('name', labels);

    for (const d of docData ?? []) {
      if (map[d.name]) {
        (map[d.name] as any).source_url = d.source_url ?? null;
      }
    }
  }

  return NextResponse.json({ success: true, data: Object.values(map) });
}

// ── PATCH — edit label and/or url ─────────────────────────

export async function PATCH(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: { source_label?: string; new_label?: string; url?: string | null };
  try { body = await request.json(); } catch { return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 }); }

  const { source_label, new_label, url } = body;
  if (!source_label?.trim()) return NextResponse.json({ success: false, error: 'source_label is required' }, { status: 400 });

  const cleanNewLabel = new_label?.trim();
  const cleanUrl = url?.trim() || null;

  // If renaming, update chunks and document name
  if (cleanNewLabel && cleanNewLabel !== source_label) {
    await supabaseAdmin
      .from('document_chunks')
      .update({ source_label: cleanNewLabel })
      .eq('firm_id', ctx.firmId)
      .eq('source_type', 'irs_publication')
      .eq('source_label', source_label);
  }

  // Update document record (name + source_url)
  const updatePayload: Record<string, any> = { source_url: cleanUrl };
  if (cleanNewLabel && cleanNewLabel !== source_label) updatePayload.name = cleanNewLabel;

  await supabaseAdmin
    .from('documents')
    .update(updatePayload)
    .eq('firm_id', ctx.firmId)
    .eq('name', source_label);

  return NextResponse.json({ success: true });
}

// ── DELETE — remove IRS publication ───────────────────────

export async function DELETE(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: { source_label?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 }); }

  const { source_label } = body;
  if (!source_label?.trim()) return NextResponse.json({ success: false, error: 'source_label is required' }, { status: 400 });

  // Delete all chunks for this publication
  await supabaseAdmin
    .from('document_chunks')
    .delete()
    .eq('firm_id', ctx.firmId)
    .eq('source_type', 'irs_publication')
    .eq('source_label', source_label);

  // Delete the document record
  await supabaseAdmin
    .from('documents')
    .delete()
    .eq('firm_id', ctx.firmId)
    .eq('name', source_label);

  return NextResponse.json({ success: true });
}

// ── POST — ingest IRS publication ─────────────────────────

export async function POST(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid form data' }, { status: 400 });
  }

  const file = formData.get('file') as File | null;
  const label = (formData.get('label') as string | null)?.trim();
  const url = (formData.get('url') as string | null)?.trim() || null;

  if (!file) return NextResponse.json({ success: false, error: 'No file provided' }, { status: 400 });
  if (!label) return NextResponse.json({ success: false, error: 'label is required' }, { status: 400 });

  const isHtml = file.type === 'text/html' || file.name.endsWith('.html') || file.name.endsWith('.htm');
  if (!isHtml) {
    return NextResponse.json({ success: false, error: 'Only HTML files are supported. Save the IRS publication page as "Webpage, HTML Only" from your browser.' }, { status: 400 });
  }
  if (file.size > 50 * 1024 * 1024) {
    return NextResponse.json({ success: false, error: 'File too large (max 50 MB)' }, { status: 400 });
  }

  // Strip HTML to plain text
  let extractedText: string;
  try {
    const raw = await file.text();
    extractedText = htmlToText(raw);
  } catch (err: any) {
    return NextResponse.json({ success: false, error: `HTML extraction failed: ${err.message}` }, { status: 422 });
  }

  if (!extractedText || extractedText.length < 500) {
    return NextResponse.json({ success: false, error: 'No usable text could be extracted — check the file is the full publication HTML page' }, { status: 422 });
  }

  const chunks = chunkText(extractedText);
  if (chunks.length === 0) {
    return NextResponse.json({ success: false, error: 'Document produced no usable chunks' }, { status: 422 });
  }

  // Delete any existing chunks for this label (re-ingestion support)
  await supabaseAdmin
    .from('document_chunks')
    .delete()
    .eq('firm_id', ctx.firmId)
    .eq('source_type', 'irs_publication')
    .eq('source_label', label);

  // Upsert document record
  let documentId: string;
  const { data: existingDoc } = await supabaseAdmin
    .from('documents')
    .select('id')
    .eq('firm_id', ctx.firmId)
    .eq('name', label)
    .single();

  if (existingDoc) {
    documentId = existingDoc.id;
    await supabaseAdmin.from('documents').update({ source_url: url }).eq('id', documentId);
  } else {
    const { data: newDoc, error: docErr } = await supabaseAdmin
      .from('documents')
      .insert({
        firm_id: ctx.firmId,
        name: label,
        source_url: url,
        file_path: `irs_publications/${label.replace(/\s+/g, '_').toLowerCase()}.html`,
        file_type: 'html',
        file_size_bytes: file.size,
        is_active: true,
        chunk_count: chunks.length,
      })
      .select('id')
      .single();

    if (docErr || !newDoc) {
      return NextResponse.json({ success: false, error: 'Failed to create document record' }, { status: 500 });
    }
    documentId = newDoc.id;
  }

  // Embed + insert all chunks
  let inserted = 0;
  let failed = 0;

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    let embedding: number[];
    try {
      embedding = await embedText(chunk.content);
    } catch (err: any) {
      console.error(`[irs ingest] chunk ${i} embed failed:`, err.message);
      failed++;
      continue;
    }

    const { error: insertErr } = await supabaseAdmin.from('document_chunks').insert({
      document_id: documentId,
      firm_id: ctx.firmId,
      chunk_index: i,
      content: chunk.content,
      char_start: chunk.charStart,
      char_end: chunk.charEnd,
      source_type: 'irs_publication',
      source_label: label,
      embedding,
    });

    if (insertErr) {
      console.error(`[irs ingest] chunk ${i} insert failed:`, insertErr.message);
      failed++;
    } else {
      inserted++;
    }
  }

  // Update chunk count on document
  await supabaseAdmin.from('documents').update({ chunk_count: inserted }).eq('id', documentId);

  return NextResponse.json({
    success: true,
    data: { label, chunk_count: inserted, failed, document_id: documentId },
  });
}
