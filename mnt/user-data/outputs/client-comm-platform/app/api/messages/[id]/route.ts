/**
 * app/api/messages/[id]/route.ts
 *
 * PATCH /api/messages/:id  - Approve, reject, or edit an AI message
 *
 * Used by firm users in the dashboard to:
 *   - Approve a pending AI response (sends it to client)
 *   - Reject a pending AI response
 *   - Edit and send a modified version
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

type Params = { params: { id: string } };

export async function PATCH(request: NextRequest, { params }: Params) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: {
    action: 'approve' | 'reject' | 'edit_and_send';
    edited_content?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid JSON body' },
      { status: 400 }
    );
  }

  if (!['approve', 'reject', 'edit_and_send'].includes(body.action)) {
    return NextResponse.json(
      { success: false, error: 'action must be approve | reject | edit_and_send' },
      { status: 400 }
    );
  }

  if (body.action === 'edit_and_send' && !body.edited_content?.trim()) {
    return NextResponse.json(
      { success: false, error: 'edited_content is required for edit_and_send' },
      { status: 400 }
    );
  }

  try {
    // Fetch message with conversation info
    const { data: message, error: msgErr } = await supabaseAdmin
      .from('messages')
      .select(`*, conversation:conversations(firm_id, ai_handled_count, firm_handled_count)`)
      .eq('id', params.id)
      .single();

    if (msgErr || !message) {
      return NextResponse.json(
        { success: false, error: 'Message not found' },
        { status: 404 }
      );
    }

    // Verify the message belongs to this firm
    if (message.conversation.firm_id !== ctx.firmId) {
      return NextResponse.json(
        { success: false, error: 'Forbidden' },
        { status: 403 }
      );
    }

    // Only pending_approval messages can be actioned
    if (message.status !== 'pending_approval') {
      return NextResponse.json(
        {
          success: false,
          error: `Message is already in status: ${message.status}`,
        },
        { status: 409 }
      );
    }

    // Build update based on action
    const now = new Date().toISOString();
    let updates: Record<string, any> = {
      approved_by: ctx.userId,
      approved_at: now,
    };

    let convUpdates: Record<string, any> = {};

    switch (body.action) {
      case 'approve':
        updates.status = 'sent';
        convUpdates.ai_handled_count =
          (message.conversation.ai_handled_count ?? 0) + 1;
        break;

      case 'reject':
        updates.status = 'rejected';
        // Firm rejected — mark conversation for manual handling
        convUpdates.status = 'taken_over';
        convUpdates.taken_over_by = ctx.userId;
        convUpdates.taken_over_at = now;
        convUpdates.firm_handled_count =
          (message.conversation.firm_handled_count ?? 0) + 1;
        break;

      case 'edit_and_send':
        updates.status = 'edited_sent';
        updates.edited_content = body.edited_content!.trim();
        // Edited = counts as firm intervention
        convUpdates.firm_handled_count =
          (message.conversation.firm_handled_count ?? 0) + 1;
        break;
    }

    // Apply message update
    const { data: updatedMessage, error: updateErr } = await supabaseAdmin
      .from('messages')
      .update(updates)
      .eq('id', params.id)
      .select()
      .single();

    if (updateErr) throw updateErr;

    // Apply conversation update if needed
    if (Object.keys(convUpdates).length > 0) {
      await supabaseAdmin
        .from('conversations')
        .update(convUpdates)
        .eq('id', message.conversation_id);
    }

    return NextResponse.json({ success: true, data: updatedMessage });
  } catch (err: any) {
    console.error('[PATCH /api/messages/:id]', err);
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 }
    );
  }
}
