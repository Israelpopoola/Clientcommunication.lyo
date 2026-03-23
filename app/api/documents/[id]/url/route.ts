import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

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

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile } = await admin
    .from('profiles')
    .select('id, firm_id, role')
    .eq('id', user.id)
    .single();

  if (!profile) return NextResponse.json({ error: 'Profile not found' }, { status: 404 });

  const { data: doc } = await admin
    .from('client_documents')
    .select('id, firm_id, client_id, conversation_id, storage_path, file_name')
    .eq('id', params.id)
    .single();

  if (!doc) return NextResponse.json({ error: 'Document not found' }, { status: 404 });

  // Access check: must be the client who owns it, or a firm_user in the same firm
  const isOwner = doc.client_id === user.id;
  const isFirmUser = profile.role === 'firm_user' && profile.firm_id === doc.firm_id;

  if (!isOwner && !isFirmUser) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  // Expiry: 1hr for clients, 4hrs for firm users
  const expiresIn = profile.role === 'firm_user' ? 14400 : 3600;

  const { data: signedData, error: signErr } = await admin.storage
    .from('client-documents')
    .createSignedUrl(doc.storage_path, expiresIn);

  if (signErr || !signedData) {
    return NextResponse.json({ error: 'Could not generate URL' }, { status: 500 });
  }

  // When a firm user views a document, insert a system read notification for the client
  if (isFirmUser && doc.conversation_id) {
    await admin.from('messages').insert({
      conversation_id: doc.conversation_id,
      sender_id: user.id,
      sender_type: 'ai',
      content: `Your advisor has viewed ${doc.file_name}.`,
      status: 'sent',
      source_type: 'system',
    });
  }

  return NextResponse.json({
    url: signedData.signedUrl,
    file_name: doc.file_name,
    expires_in: expiresIn,
  });
}
