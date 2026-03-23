/**
 * app/api/conversations/[id]/messages/route.ts
 *
 * GET  /api/conversations/:id/messages  - Get message history
 * POST /api/conversations/:id/messages  - Send a message (triggers AI pipeline)
 *
 * This is the most critical route in the system.
 * When a client sends a message, the full automation pipeline runs here.
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { runAutomationPipeline } from '@/lib/automation/decision';
import type { Firm } from '@/types';

type Params = { params: { id: string } };

// ── GET: Message history --------------------------------------

export async function GET(request: NextRequest, { params }: Params) {
  const result = await requireAuth(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { searchParams } = new URL(request.url);
  const limit  = parseInt(searchParams.get('limit')  ?? '50');
  const before = searchParams.get('before'); // cursor-based pagination

  try {
    // Verify access to the conversation
    const { data: conv, error: convErr } = await supabaseAdmin
      .from('conversations')
      .select('client_id, firm_id')
      .eq('id', params.id)
      .single();

    if (convErr || !conv) {
      return NextResponse.json({ success: false, error: 'Conversation not found' }, { status: 404 });
    }

    const isOwner    = conv.client_id === ctx.userId;
    const isFirmUser = ctx.profile.role === 'firm_user' && conv.firm_id === ctx.firmId;

    if (!isOwner && !isFirmUser) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    let query = supabaseAdmin
      .from('messages')
      .select(`
        id, sender_type, content, confidence_score, is_flagged, flag_reason,
        source_type, status, approval_deadline, edited_content,
        prompt_tokens, completion_tokens, created_at,
        sender:profiles!messages_sender_id_fkey(id, full_name, role)
      `)
      .eq('conversation_id', params.id)
      .order('created_at', { ascending: true })
      .limit(limit);

    if (before) {
      query = query.lt('created_at', before);
    }

    // Clients don't see pending_approval messages (not sent yet)
    if (ctx.profile.role === 'client') {
      query = query.not('status', 'eq', 'pending_approval');
      query = query.not('status', 'eq', 'rejected');
    }

    const { data: messages, error: msgErr } = await query;

    if (msgErr) throw msgErr;

    return NextResponse.json({ success: true, data: messages });
  } catch (err: any) {
    console.error('[GET /api/conversations/:id/messages]', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// ── POST: Send message (AI pipeline) -------------------------

export async function POST(request: NextRequest, { params }: Params) {
  const result = await requireAuth(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: { content: string; sender_type?: 'client' | 'firm_user' };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  if (!body.content?.trim()) {
    return NextResponse.json({ success: false, error: 'content is required' }, { status: 400 });
  }

  try {
    // ── Fetch conversation & firm ─────────────────────────────
    const { data: conv, error: convErr } = await supabaseAdmin
      .from('conversations')
      .select(`*, firm:firms(*)`)
      .eq('id', params.id)
      .single();

    if (convErr || !conv) {
      return NextResponse.json({ success: false, error: 'Conversation not found' }, { status: 404 });
    }

    const firm: Firm = conv.firm;

    // ── Access control ────────────────────────────────────────
    const isConversationClient = conv.client_id === ctx.userId;
    const isFirmUser = ctx.profile.role === 'firm_user' && conv.firm_id === ctx.firmId;

    if (!isConversationClient && !isFirmUser) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    // Determine actual sender type
    const senderType = isFirmUser ? 'firm_user' : 'client';

    // ── Store the incoming message ────────────────────────────
    const { data: clientMessage, error: msgErr } = await supabaseAdmin
      .from('messages')
      .insert({
        conversation_id: params.id,
        sender_id: ctx.userId,
        sender_type: senderType,
        content: body.content.trim(),
        status: 'sent',
      })
      .select()
      .single();

    if (msgErr) throw msgErr;

    // Update message counter on conversation
    await supabaseAdmin
      .from('conversations')
      .update({
        message_count: (conv.message_count ?? 0) + 1,
        firm_handled_count: isFirmUser
          ? (conv.firm_handled_count ?? 0) + 1
          : conv.firm_handled_count,
      })
      .eq('id', params.id);

    // ── If firm user is responding manually, no AI needed ────
    if (isFirmUser) {
      return NextResponse.json(
        { success: true, data: { clientMessage, aiMessage: null } },
        { status: 201 }
      );
    }

    // ── If conversation is taken over, no AI response ────────
    if (conv.status === 'taken_over') {
      return NextResponse.json(
        { success: true, data: { clientMessage, aiMessage: null } },
        { status: 201 }
      );
    }

    // ── Run the AI automation pipeline ───────────────────────
    const decision = await runAutomationPipeline({
      firmId: conv.firm_id,
      conversationId: params.id,
      clientMessage: body.content.trim(),
      firm,
    });

    const { aiResult } = decision;

    // Determine message status based on decision
    let aiMessageStatus: 'sent' | 'pending_approval' | 'rejected' = 'sent';
    let approvalDeadline: string | null = null;

    if (decision.requiresEscalation) {
      // Don't auto-send; mark conversation for review
      aiMessageStatus = 'pending_approval'; // Will show in firm dashboard
      approvalDeadline = null;
    } else if (decision.requiresApproval && decision.approvalDeadline) {
      aiMessageStatus = 'pending_approval';
      approvalDeadline = decision.approvalDeadline.toISOString();
    }
    // else: shouldAutoSend = true, status remains 'sent'

    // ── Store the AI message ──────────────────────────────────
    const { data: aiMessage, error: aiMsgErr } = await supabaseAdmin
      .from('messages')
      .insert({
        conversation_id: params.id,
        sender_id: null, // AI has no user ID
        sender_type: 'ai',
        content: aiResult.content,
        confidence_score: aiResult.confidenceScore,
        is_flagged: aiResult.flagged,
        flag_reason: aiResult.flagReason,
        source_type: aiResult.sourceType,
        source_id: aiResult.sourceId,
        status: aiMessageStatus,
        approval_deadline: approvalDeadline,
        prompt_tokens: aiResult.promptTokens,
        completion_tokens: aiResult.completionTokens,
      })
      .select()
      .single();

    if (aiMsgErr) throw aiMsgErr;

    // ── Update conversation status ────────────────────────────
    const newConvUpdates: Record<string, any> = {
      message_count: (conv.message_count ?? 0) + 2, // client + AI
    };

    if (decision.requiresEscalation) {
      newConvUpdates.status = 'pending_review';
      newConvUpdates.escalated_at = new Date().toISOString();
    } else if (decision.shouldAutoSend) {
      newConvUpdates.ai_handled_count = (conv.ai_handled_count ?? 0) + 1;
    }

    await supabaseAdmin
      .from('conversations')
      .update(newConvUpdates)
      .eq('id', params.id);

    // ── Schedule approval deadline check (if in approval window) ──
    // In production, use Vercel cron or a queue (e.g., Inngest, QStash).
    // For MVP, approval is handled via POST /api/messages/:id/approve
    // or via the cron job at /api/cron/process-approvals

    return NextResponse.json(
      {
        success: true,
        data: {
          clientMessage,
          aiMessage,
          decision: {
            autoSent: decision.shouldAutoSend,
            requiresApproval: decision.requiresApproval,
            requiresEscalation: decision.requiresEscalation,
            confidenceScore: aiResult.confidenceScore,
            flagged: aiResult.flagged,
          },
        },
      },
      { status: 201 }
    );
  } catch (err: any) {
    console.error('[POST /api/conversations/:id/messages]', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
