import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '../../../lib/utils/auth';
import { supabaseAdmin } from '../../../lib/supabase/admin';
import { ingestDocument } from '../../../lib/utils/document-parser';

export async function GET(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;
  const { data, error } = await supabaseAdmin.from('documents').select('id, name, file_type, file_size_bytes, chunk_count, is_active, created_at').eq('firm_id', ctx.firmId).order('created_at', { ascending: false });
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data });
}

export async function POST(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let formData: FormData;
  try { formData = await request.formData(); } catch { return NextResponse.json({ success: false, error: 'Expected multipart/form-data' }, { status: 400 }); }

  const file = formData.get('file') as File | null;
  if (!file) return NextResponse.json({ success: false, error: 'file is required' }, { status: 400 });

  const MAX_BYTES = 20 * 1024 * 1024;
  if (file.size > MAX_BYTES) return NextResponse.json({ success: false, error: 'File exceeds 20MB limit' }, { status: 413 });

  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!['pdf', 'docx', 'txt'].includes(extension)) return NextResponse.json({ success: false, error: 'Unsupported file type' }, { status: 415 });

  try {
    const timestamp = Date.now();
    const safeFilename = file.name.replace(/[^a-z0-9._-]/gi, '_');
    const storagePath = `${ctx.firmId}/${timestamp}_${safeFilename}`;
    const fileBuffer = await file.arrayBuffer();

    const { error: uploadError } = await supabaseAdmin.storage.from('documents').upload(storagePath, fileBuffer, { contentType: file.type, upsert: false });
    if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);

    const { data: document, error: dbError } = await supabaseAdmin.from('documents').insert({ firm_id: ctx.firmId, name: formData.get('name')?.toString() ?? file.name, file_path: storagePath, file_type: extension, file_size_bytes: file.size, is_active: true, uploaded_by: ctx.userId }).select().single();
    if (dbError) { await supabaseAdmin.storage.from('documents').remove([storagePath]); throw dbError; }

    ingestDocument(document.id, ctx.firmId).catch(console.error);
    return NextResponse.json({ success: true, data: document }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
