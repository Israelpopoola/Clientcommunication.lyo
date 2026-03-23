import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/utils/auth';
import { supabaseAdmin } from '../../../../lib/supabase/admin';

type Params = { params: { id: string } };

export async function PATCH(request: NextRequest, { params }: Params) {
  const result = await requireAuth(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: any;
  try { body = await request.json(); }
  catch { return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 }); }

  // Client: only allowed to set client_bypassed_approval = true on their own messages
  if (ctx.profile.role === 'client') {
    if (body.client_bypassed_approval !== true) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }
    try {
      const { data: message } = await supabaseAdmin
        .from('messages')
        .select('id, conversation_id')
        .eq('id', params.id)
        .single();
      if (!message) return NextResponse.json({ success: false, error: 'Message not found' }, { status: 404 });

      const { data: conv } = await supabaseAdmin
        .from('conversations')
        .select('client_id')
        .eq('id', (message as any).conversation_id)
        .single();
      if (!conv || (conv as any).client_id !== ctx.userId) {
        return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
      }

      const { data, error } = await supabaseAdmin
        .from('messages')
        .update({ client_bypassed_approval: true })
        .eq('id', params.id)
        .select()
        .single();
      if (error) throw error;
      return NextResponse.json({ success: true, data });
    } catch (err: any) {
      return NextResponse.json({ success: false, error: err.message }, { status: 500 });
    }
  }

  // Firm user actions
  if (ctx.profile.role !== 'firm_user') {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }

  if (!['approve', 'reject', 'edit_and_send'].includes(body.action)) {
    return NextResponse.json({ success: false, error: 'action must be approve | reject | edit_and_send' }, { status: 400 });
  }

  const MAX_CONTENT_LENGTH = 10_000;
  if (body.edited_content && body.edited_content.length > MAX_CONTENT_LENGTH) {
    return NextResponse.json({ success: false, error: `edited_content exceeds ${MAX_CONTENT_LENGTH} character limit` }, { status: 400 });
  }

  try {
    const { data: message } = await supabaseAdmin.from('messages').select('*, conversation:conversations(firm_id, ai_handled_count, firm_handled_count)').eq('id', params.id).single();
    if (!message) return NextResponse.json({ success: false, error: 'Message not found' }, { status: 404 });
    if ((message as any).conversation.firm_id !== ctx.firmId) return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    if ((message as any).status !== 'pending_approval') return NextResponse.json({ success: false, error: `Message already in status: ${(message as any).status}` }, { status: 409 });

    const now = new Date().toISOString();
    const conv = (message as any).conversation;
    let updates: Record<string, any> = { approved_by: ctx.userId, approved_at: now };
    let convUpdates: Record<string, any> = {};

    console.log('[messages PATCH] received', { messageId: params.id, action: body.action, edited_content: body.edited_content });

    if (body.action === 'approve') {
      updates.status = 'sent';
      const trimmed = body.edited_content?.trim();
      if (trimmed) {
        updates.content = trimmed;
        updates.edited_content = trimmed;
      }
      convUpdates.ai_handled_count = (conv.ai_handled_count ?? 0) + 1;
    } else if (body.action === 'reject') {
      updates.status = 'rejected';
      convUpdates.firm_handled_count = (conv.firm_handled_count ?? 0) + 1;
    } else if (body.action === 'edit_and_send') {
      const trimmed = body.edited_content?.trim();
      updates.status = 'edited_sent';
      updates.edited_content = trimmed ?? null;
      if (trimmed) updates.content = trimmed;
      convUpdates.firm_handled_count = (conv.firm_handled_count ?? 0) + 1;
    }

    console.log('[messages PATCH] applying updates', updates);
    const { data, error } = await supabaseAdmin.from('messages').update(updates).eq('id', params.id).select().single();
    if (error) throw error;
    if (Object.keys(convUpdates).length > 0) await supabaseAdmin.from('conversations').update(convUpdates).eq('id', (message as any).conversation_id);

    // Insert an internal note visible only to firm users when Leo's response is rejected
    if (body.action === 'reject') {
      await supabaseAdmin.from('messages').insert({
        conversation_id: (message as any).conversation_id,
        sender_type: 'firm_user',
        sender_id: ctx.userId,
        content: "Leo's response was rejected by the advisor.",
        status: 'sent',
        source_type: 'internal',
      });
    }

    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
