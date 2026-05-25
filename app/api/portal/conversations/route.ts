import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { rateLimitStandard } from '@/lib/rate-limit';

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

async function getAuthUserId(req: NextRequest): Promise<string | null> {
  // Prefer httpOnly cookie (set by /api/auth/login); fall back to Bearer header
  const cookieToken = req.cookies.get('cc_token')?.value;
  const authHeader = req.headers.get('authorization') || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  const token = cookieToken || bearerToken;
  if (!token) return null;

  const supabaseClient = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { global: { headers: { Authorization: `Bearer ${token}` } } }
  );
  const { data: { user }, error } = await supabaseClient.auth.getUser();
  if (error || !user) return null;
  return user.id;
}

// GET /api/portal/conversations — returns all conversations + messages for this client
export async function GET(req: NextRequest) {
  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  

  // Get profile to confirm they are a client
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('id, full_name, email, role, firm_id')
    .eq('id', userId)
    .single();

  if (!profile || profile.role !== 'client') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  // Get their conversations
  const { data: conversations } = await supabaseAdmin
    .from('conversations')
    .select('id, subject, status, channel, created_at, updated_at')
    .eq('client_id', userId)
    .order('updated_at', { ascending: false });

  if (!conversations || conversations.length === 0) {
    return NextResponse.json({ conversations: [], profile });
  }

  // Fetch firm's confidence threshold for the portal to apply hold logic
  const { data: firmData } = await supabaseAdmin
    .from('firms')
    .select('confidence_threshold, approval_window_secs')
    .eq('id', profile.firm_id)
    .single();
  const confidence_threshold: number = firmData?.confidence_threshold ?? 0.7;
  const approval_window_secs: number = firmData?.approval_window_secs ?? 90;

  // Get messages for all conversations
  const conversationIds = conversations.map(c => c.id);
  const { data: messages } = await supabaseAdmin
    .from('messages')
    .select('id, conversation_id, sender_type, content, status, created_at, channel, confidence_score, client_bypassed_approval')
    .in('conversation_id', conversationIds)
    .or('source_type.is.null,source_type.neq.internal')
    .order('created_at', { ascending: true });

  // Group messages by conversation
  const messageMap: Record<string, any[]> = {};
  for (const msg of messages || []) {
    if (!messageMap[msg.conversation_id]) messageMap[msg.conversation_id] = [];
    messageMap[msg.conversation_id].push(msg);
  }

  const result = conversations.map(c => ({
    ...c,
    messages: messageMap[c.id] || [],
  }));

  return NextResponse.json({ conversations: result, profile, confidence_threshold, approval_window_secs });
}

// POST /api/portal/conversations — send a new message from the client
export async function POST(req: NextRequest) {
  const limit = await rateLimitStandard(req);
  if (limit) return limit;

  const userId = await getAuthUserId(req);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  
  const { conversation_id, content } = await req.json();

  if (!content?.trim()) {
    return NextResponse.json({ error: 'Message content required' }, { status: 400 });
  }

  // Verify conversation belongs to this client
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('id, firm_id, role, leo_enabled')
    .eq('id', userId)
    .single();

  if (!profile || profile.role !== 'client') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  let convId = conversation_id;

  if (!convId) {
    // Create new conversation
    const { data: newConv, error: convErr } = await supabaseAdmin
      .from('conversations')
      .insert({
        firm_id: profile.firm_id,
        client_id: userId,
        status: 'active',
        subject: content.slice(0, 80),
        channel: 'web',
      })
      .select('id')
      .single();

    if (convErr || !newConv) {
      return NextResponse.json({ error: 'Failed to create conversation' }, { status: 500 });
    }
    convId = newConv.id;
  } else {
    // Verify ownership
    const { data: conv } = await supabaseAdmin
      .from('conversations')
      .select('client_id')
      .eq('id', convId)
      .single();

    if (!conv || conv.client_id !== userId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
  }

  // Insert the client message
  const { data: message, error: msgErr } = await supabaseAdmin
    .from('messages')
    .insert({
      conversation_id: convId,
      sender_id: userId,
      sender_type: 'client',
      content: content.trim(),
      status: 'sent',
      channel: 'web',
    })
    .select('id, content, sender_type, status, created_at')
    .single();

  if (msgErr || !message) {
    return NextResponse.json({ error: 'Failed to send message' }, { status: 500 });
  }

  // Trigger the AI pipeline (skipped if Leo is disabled for this client)
  if (profile.leo_enabled !== false) {
    try {
      const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://lyoclientcomm.vercel.app';
      await fetch(`${baseUrl}/api/messages/process`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversation_id: convId, message_id: message.id }),
      });
    } catch (_) {
      // AI pipeline failure is non-blocking — message is still saved
    }
  }

  return NextResponse.json({ message, conversation_id: convId });
}
