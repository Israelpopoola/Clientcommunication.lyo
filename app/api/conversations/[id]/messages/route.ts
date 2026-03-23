import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '../../../../../lib/utils/auth';
import { supabaseAdmin } from '../../../../../lib/supabase/admin';
import { runAutomationPipeline } from '../../../../../lib/automation/decision';
import type { Firm } from '../../../../../types';

type Params = { params: { id: string } };

export async function GET(request: NextRequest, { params }: Params) {
  const result = await requireAuth(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  try {
    const { data: conv } = await supabaseAdmin
      .from('conversations')
      .select('client_id, firm_id')
      .eq('id', params.id)
      .single();

    if (!conv) return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });

    const convData = conv as { client_id: string; firm_id: string };
    const isOwner = convData.client_id === ctx.userId;
    const isFirmUser = ctx.profile.role === 'firm_user' && convData.firm_id === ctx.firmId;
    if (!isOwner && !isFirmUser) return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });

    let query = supabaseAdmin
      .from('messages')
      .select('id, sender_type, content, confidence_score, is_flagged, flag_reason, source_type, status, approval_deadline, edited_content, created_at, client_bypassed_approval')
      .eq('conversation_id', params.id)
      .order('created_at', { ascending: true })
      .limit(500);

    const { data, error } = await query;
    if (error) throw error;
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: Params) {
  const result = await requireAuth(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: { content: string };
  try { body = await request.json(); }
  catch { return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 }); }

  if (!body.content?.trim()) return NextResponse.json({ success: false, error: 'content is required' }, { status: 400 });

  try {
    const { data: convRaw } = await supabaseAdmin
      .from('conversations')
      .select('*, firm:firms(*)')
      .eq('id', params.id)
      .single();

    if (!convRaw) return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });

    const conv = convRaw as any;
    const firm = conv.firm as Firm;

    const isConversationClient = conv.client_id === ctx.userId;
    const isFirmUser = ctx.profile.role === 'firm_user' && conv.firm_id === ctx.firmId;
    if (!isConversationClient && !isFirmUser) return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });

    const senderType = isFirmUser ? 'firm_user' : 'client';
    const { data: clientMessage, error: msgErr } = await supabaseAdmin
      .from('messages')
      .insert({ conversation_id: params.id, sender_id: ctx.userId, sender_type: senderType, content: body.content.trim(), status: 'sent' })
      .select()
      .single();
    if (msgErr) throw msgErr;

    if (isFirmUser || conv.status === 'taken_over') {
      return NextResponse.json({ success: true, data: { clientMessage, aiMessage: null } }, { status: 201 });
    }

    const decision = await runAutomationPipeline({
      firmId: conv.firm_id,
      conversationId: params.id,
      clientMessage: body.content.trim(),
      firm,
    });

    const { aiResult } = decision;
    let aiMessageStatus: 'sent' | 'pending_approval' = 'sent';
    let approvalDeadline: string | null = null;

    if (decision.requiresEscalation) {
      aiMessageStatus = 'pending_approval';
    } else if (decision.requiresApproval && decision.approvalDeadline) {
      aiMessageStatus = 'pending_approval';
      approvalDeadline = decision.approvalDeadline.toISOString();
    }

    const { data: aiMessage, error: aiMsgErr } = await supabaseAdmin
      .from('messages')
      .insert({
        conversation_id: params.id,
        sender_id: null,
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

    if (decision.requiresEscalation) {
      await supabaseAdmin.from('conversations').update({ status: 'pending_review', escalated_at: new Date().toISOString() }).eq('id', params.id);
    } else if (decision.shouldAutoSend) {
      await supabaseAdmin.from('conversations').update({ ai_handled_count: (conv.ai_handled_count ?? 0) + 1 }).eq('id', params.id);
    }

    return NextResponse.json({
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
    }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
