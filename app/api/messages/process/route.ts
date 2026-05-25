import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { runAutomationPipeline } from '@/lib/automation/decision';
import { rateLimitAI } from '@/lib/rate-limit';

export async function POST(req: NextRequest) {
  const limit = await rateLimitAI(req);
  if (limit) return limit;

  // Require authentication — prevents unauthenticated AI pipeline triggering
  const authResult = await requireAuth(req);
  if ('response' in authResult) return authResult.response;
  const { ctx } = authResult;

  let body: Record<string, any>;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }

  const messageId: string = body.messageId ?? body.message_id;
  if (!messageId) {
    return NextResponse.json({ error: 'messageId required' }, { status: 400 });
  }

  // Fetch the message
  const { data: message } = await supabaseAdmin
    .from('messages')
    .select('id, conversation_id, content, sender_type, created_at')
    .eq('id', messageId)
    .single();

  if (!message) {
    return NextResponse.json({ error: 'Message not found' }, { status: 404 });
  }
  if (message.sender_type !== 'client') {
    return NextResponse.json({ ok: true, skipped: 'not a client message' });
  }

  // Ownership check — verify the caller has access to this conversation
  const { data: conversation } = await supabaseAdmin
    .from('conversations')
    .select('id, firm_id, client_id, status')
    .eq('id', message.conversation_id)
    .single();

  if (!conversation) {
    return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
  }

  const isClient = ctx.profile.role === 'client' && conversation.client_id === ctx.userId;
  const isFirmUser = ctx.profile.role === 'firm_user' && ctx.firmId === conversation.firm_id;
  if (!isClient && !isFirmUser) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (conversation.status === 'taken_over') {
    return NextResponse.json({ ok: true, skipped: 'firm has taken over' });
  }

  // Idempotency check — if Leo already replied after this message, do nothing
  const { data: existingReply } = await supabaseAdmin
    .from('messages')
    .select('id')
    .eq('conversation_id', message.conversation_id)
    .eq('sender_type', 'ai')
    .gt('created_at', message.created_at)
    .limit(1)
    .maybeSingle();

  if (existingReply) {
    return NextResponse.json({ ok: true, skipped: 'already processed' });
  }

  // Safety net: skip pipeline if Leo is disabled for this client
  const { data: clientProfile } = await supabaseAdmin
    .from('profiles')
    .select('leo_enabled')
    .eq('id', conversation.client_id)
    .single();

  if (clientProfile && clientProfile.leo_enabled === false) {
    return NextResponse.json({ ok: true, skipped: 'leo disabled' });
  }

  const { data: firm } = await supabaseAdmin
    .from('firms')
    .select('*')
    .eq('id', conversation.firm_id)
    .single();

  if (!firm) {
    return NextResponse.json({ error: 'Firm not found' }, { status: 404 });
  }

  const decision = await runAutomationPipeline({
    firmId: conversation.firm_id,
    conversationId: conversation.id,
    clientMessage: message.content,
    firm,
  });

  const { aiResult, requiresEscalation } = decision;

  const confidenceScore: number = aiResult.confidenceScore ?? 1;
  const approvalMode: boolean = firm.approval_mode ?? false;
  const confidenceThreshold: number = firm.confidence_threshold ?? 0.7;

  const status: 'sent' | 'pending_approval' =
    (approvalMode && confidenceScore < confidenceThreshold) || requiresEscalation
      ? 'pending_approval'
      : 'sent';

  // Only set a deadline if this is a normal approval window (not an AI failure escalation).
  // Escalated messages require manual review — the cron must not auto-send them.
  const approvalDeadline =
    status === 'pending_approval' && !requiresEscalation && firm.approval_window_secs
      ? new Date(Date.now() + firm.approval_window_secs * 1000).toISOString()
      : null;

  await supabaseAdmin.from('messages').insert({
    conversation_id: conversation.id,
    sender_type: 'ai',
    content: aiResult.content,
    status,
    confidence_score: confidenceScore,
    is_flagged: aiResult.flagged,
    flag_reason: aiResult.flagReason,
    source_type: aiResult.sourceType,
    source_id: aiResult.sourceId,
    prompt_tokens: aiResult.promptTokens,
    completion_tokens: aiResult.completionTokens,
    approval_deadline: approvalDeadline,
  });

  if (requiresEscalation) {
    await supabaseAdmin
      .from('conversations')
      .update({ status: 'pending_review' })
      .eq('id', conversation.id);
  }

  return NextResponse.json({ ok: true, status, flagged: aiResult.flagged });
}
