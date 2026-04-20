import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } }
);

async function getAuthUser(req: NextRequest) {
  const cookieToken = req.cookies.get('cc_token')?.value;
  const authHeader = req.headers.get('authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  const token = cookieToken || bearerToken;
  if (!token) return null;
  const client = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  );
  const { data: { user } } = await client.auth.getUser();
  return user ?? null;
}

export async function GET(req: NextRequest) {
  const user = await getAuthUser(req);
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: profile } = await admin
    .from('profiles')
    .select('id, role')
    .eq('id', user.id)
    .single();

  if (!profile || profile.role !== 'client') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { data: docs, error } = await admin
    .from('client_documents')
    .select('id, file_name, file_size, created_at, conversation_id')
    .eq('client_id', user.id)
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Fetch conversation subjects for the unique conversation IDs
  const convIds = [...new Set((docs || []).map((d: any) => d.conversation_id).filter(Boolean))];
  let convMap: Record<string, string> = {};
  if (convIds.length > 0) {
    const { data: convs } = await admin
      .from('conversations')
      .select('id, subject')
      .in('id', convIds);
    for (const c of convs || []) {
      convMap[c.id] = c.subject || 'Conversation';
    }
  }

  const documents = (docs || []).map((d: any) => ({
    ...d,
    conversation_subject: convMap[d.conversation_id] || null,
  }));

  return NextResponse.json({ documents });
}
