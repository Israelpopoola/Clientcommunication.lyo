/**
 * app/api/documents/route.ts
 *
 * GET  /api/documents  - List firm documents
 * POST /api/documents  - Upload and ingest a new document
 *
 * Upload flow:
 *   1. Client sends multipart/form-data with the file
 *   2. File is uploaded to Supabase Storage
 *   3. Document record created in DB
 *   4. Text extraction + chunking runs asynchronously
 *
 * Supported file types: pdf, docx, txt
 * Max file size: controlled by DOCUMENT_MAX_MB env var (default: 20 MB)
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { ingestDocument } from '@/lib/utils/document-parser';

const MAX_FILE_MB = parseInt(process.env.DOCUMENT_MAX_MB ?? '20');
const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;
const ALLOWED_TYPES = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain'];
const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'txt'];

// ── GET: List documents ---------------------------------------

export async function GET(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  try {
    const { data, error } = await supabaseAdmin
      .from('documents')
      .select('id, name, file_type, file_size_bytes, chunk_count, is_active, created_at, uploaded_by')
      .eq('firm_id', ctx.firmId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// ── POST: Upload document -------------------------------------

export async function POST(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let formData: FormData;

  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ success: false, error: 'Expected multipart/form-data' }, { status: 400 });
  }

  const file = formData.get('file') as File | null;

  if (!file) {
    return NextResponse.json({ success: false, error: 'file is required in form data' }, { status: 400 });
  }

  // Validate file size
  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { success: false, error: `File exceeds maximum size of ${MAX_FILE_MB}MB` },
      { status: 413 }
    );
  }

  // Validate file type
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ALLOWED_EXTENSIONS.includes(extension)) {
    return NextResponse.json(
      { success: false, error: `Unsupported file type. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}` },
      { status: 415 }
    );
  }

  try {
    // Generate unique storage path
    const timestamp = Date.now();
    const safeFilename = file.name.replace(/[^a-z0-9._-]/gi, '_');
    const storagePath = `${ctx.firmId}/${timestamp}_${safeFilename}`;

    // Upload to Supabase Storage
    const fileBuffer = await file.arrayBuffer();
    const { error: uploadError } = await supabaseAdmin.storage
      .from('documents')
      .upload(storagePath, fileBuffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(`Storage upload failed: ${uploadError.message}`);
    }

    // Create document record in DB
    const { data: document, error: dbError } = await supabaseAdmin
      .from('documents')
      .insert({
        firm_id: ctx.firmId,
        name: formData.get('name')?.toString() ?? file.name,
        file_path: storagePath,
        file_type: extension,
        file_size_bytes: file.size,
        is_active: true,
        uploaded_by: ctx.userId,
      })
      .select()
      .single();

    if (dbError) {
      // Rollback storage upload
      await supabaseAdmin.storage.from('documents').remove([storagePath]);
      throw dbError;
    }

    // Trigger async text extraction (don't await — return immediately)
    // In production, push to a queue (QStash, Inngest, etc.)
    // For MVP, run inline but non-blocking
    ingestDocument(document.id, ctx.firmId)
      .then((result) => {
        if (!result.success) {
          console.error(`[documents] Ingestion failed for ${document.id}: ${result.error}`);
        } else {
          console.log(`[documents] Ingested ${document.id}: ${result.chunkCount} chunks`);
        }
      })
      .catch((err) => {
        console.error(`[documents] Ingestion threw for ${document.id}:`, err);
      });

    return NextResponse.json(
      {
        success: true,
        data: {
          ...document,
          _note: 'Text extraction is running in the background. Chunks will be available shortly.',
        },
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('[POST /api/documents]', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
