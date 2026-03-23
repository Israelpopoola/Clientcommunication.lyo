import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import pdfParse from 'pdf-parse';
import { rateLimitStandard } from '@/lib/rate-limit';

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

async function getAuthUser(req: NextRequest) {
  const token = req.headers.get('authorization')?.replace('Bearer ', '') ?? '';
  if (!token) return null;
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  );
  const { data: { user } } = await client.auth.getUser();
  return user ?? null;
}

export async function POST(req: NextRequest) {
  const limit = await rateLimitStandard(req);
  if (limit) return limit;

  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile } = await admin
    .from('profiles')
    .select('id, firm_id, role')
    .eq('id', user.id)
    .single();

  if (!profile || (profile.role !== 'client' && profile.role !== 'firm_user')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  const conversationId = formData.get('conversation_id') as string | null;

  if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 });
  if (!conversationId) return NextResponse.json({ error: 'conversation_id required' }, { status: 400 });

  // Validate file
  if (file.type !== 'application/pdf') {
    return NextResponse.json({ error: 'Only PDF files are allowed' }, { status: 400 });
  }
  if (file.size > 10 * 1024 * 1024) {
    return NextResponse.json({ error: 'File too large (max 10 MB)' }, { status: 400 });
  }

  // Verify the conversation and determine client_id
  let conv: { id: string; firm_id: string; client_id: string } | null = null;

  if (profile.role === 'client') {
    // Client: conversation must belong to them
    const { data } = await admin
      .from('conversations')
      .select('id, firm_id, client_id')
      .eq('id', conversationId)
      .eq('client_id', user.id)
      .single();
    conv = data;
  } else {
    // Firm user: conversation must belong to their firm
    const { data } = await admin
      .from('conversations')
      .select('id, firm_id, client_id')
      .eq('id', conversationId)
      .eq('firm_id', profile.firm_id)
      .single();
    conv = data;
  }

  if (!conv) return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });

  // client_id is always the conversation's client (not the uploader when firm_user)
  const clientId = conv.client_id;

  // Build storage path: {firm_id}/{client_id}/{doc_id}/{filename}
  const docId = crypto.randomUUID();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `${conv.firm_id}/${clientId}/${docId}/${safeName}`;

  const bytes = await file.arrayBuffer();

  // Extract text from PDF synchronously before saving
  let extractedText: string | null = null;
  try {
    const parsed = await pdfParse(Buffer.from(bytes));
    extractedText = parsed.text || null;
  } catch {
    // Non-blocking — if extraction fails, save without text
  }

  const { error: uploadErr } = await admin.storage
    .from('client-documents')
    .upload(storagePath, bytes, {
      contentType: 'application/pdf',
      upsert: false,
    });

  if (uploadErr) {
    return NextResponse.json({ error: 'Upload failed', detail: uploadErr.message }, { status: 500 });
  }

  // Insert DB row with extracted text already populated
  const { data: docRow, error: dbErr } = await admin
    .from('client_documents')
    .insert({
      id: docId,
      firm_id: conv.firm_id,
      client_id: clientId,
      conversation_id: conversationId,
      uploaded_by: user.id,
      uploader_role: profile.role,
      storage_path: storagePath,
      file_name: file.name,
      file_size: file.size,
      mime_type: 'application/pdf',
      extracted_text: extractedText,
      extraction_status: extractedText ? 'done' : 'failed',
    })
    .select('id, file_name, file_size, extraction_status, created_at')
    .single();

  if (dbErr || !docRow) {
    // Clean up storage on DB failure
    await admin.storage.from('client-documents').remove([storagePath]);
    return NextResponse.json({ error: 'Database insert failed' }, { status: 500 });
  }

  // If uploaded by a firm user, insert a system message in the conversation thread
  if (profile.role === 'firm_user') {
    await admin.from('messages').insert({
      conversation_id: conversationId,
      sender_id: user.id,
      sender_type: 'ai',
      content: `📎 ${file.name} has been attached to this conversation by your advisor.`,
      status: 'sent',
      source_type: 'system',
    });
  }

  return NextResponse.json({ document: docRow });
}
