/**
 * app/api/conversations/[id]/route.ts
 *
 * GET   /api/conversations/:id  - Get conversation details
 * PATCH /api/conversations/:id  - Update status (escalate, resolve, take over)
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

type Params = { params: { id: string } };

// ── GET: Conversation detail ----------------------------------

export async function GET(request: NextRequest, { params }: Params) {
  const result = await requireAuth(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  try {
    const { data: conversation, error } = await supabaseAdmin
      .from('conversations')
      .select(`
        *,
        client:profiles!conversations_client_id_fkey(id, full_name, email, avatar_url),
        taken_over_user:profiles!conversations_taken_over_by_fkey(id, full_name, email),
        messages(
          id, sender_type, content, confidence_score, is_flagged, flag_reason,
          source_type, status, approval_deadline, edited_content, created_at,
          sender:profiles!messages_sender_id_fkey(id, full_name, role)
        )
      `)
      .eq('id', params.id)
      .order('created_at', { foreignTable: 'messages', ascending: true })
      .single();

    if (error || !conversation) {
      return NextResponse.json(
        { success: false, error: 'Conversation not found' },
        { status: 404 }
      );
    }

    // Access control: client can only see their own; firm_user sees their firm's
    const isOwner = conversation.client_id === ctx.userId;
    const isFirmMember =
      ctx.profile.role === 'firm_user' && conversation.firm_id === ctx.firmId;

    if (!isOwner && !isFirmMember) {
      return NextResponse.json(
        { success: false, error: 'Forbidden' },
        { status: 403 }
      );
    }

    return NextResponse.json({ success: true, data: conversation });
  } catch (err: any) {
    console.error('[GET /api/conversations/:id]', err);
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 }
    );
  }
}

// ── PATCH: Update conversation --------------------------------

export async function PATCH(request: NextRequest, { params }: Params) {
  const result = await requireAuth(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: {
    status?: 'active' | 'pending_review' | 'taken_over' | 'resolved';
    take_over?: boolean;
    escalate_to?: string[]; // array of firm_user IDs
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: 'Invalid JSON body' },
      { status: 400 }
    );
  }

  try {
    // Fetch conversation to verify access
    const { data: conv, error: fetchErr } = await supabaseAdmin
      .from('conversations')
      .select('*')
      .eq('id', params.id)
      .single();

    if (fetchErr || !conv) {
      return NextResponse.json(
        { success: false, error: 'Conversation not found' },
        { status: 404 }
      );
    }

    // Access control
    const isFirmMember =
      ctx.profile.role === 'firm_user' && conv.firm_id === ctx.firmId;

    if (!isFirmMember) {
      return NextResponse.json(
        { success: false, error: 'Forbidden: firm_user access required' },
        { status: 403 }
      );
    }

    // Build update payload
    const updates: Record<string, any> = {};

    if (body.status) {
      updates.status = body.status;
      if (body.status === 'resolved') {
        updates.resolved_at = new Date().toISOString();
      }
    }

    if (body.take_over) {
      updates.status = 'taken_over';
      updates.taken_over_by = ctx.userId;
      updates.taken_over_at = new Date().toISOString();
    }

    if (body.escalate_to && Array.isArray(body.escalate_to)) {
      updates.escalated_to = body.escalate_to;
      updates.escalated_at = new Date().toISOString();
      updates.status = 'pending_review';
    }

    const { data: updated, error: updateErr } = await supabaseAdmin
      .from('conversations')
      .update(updates)
      .eq('id', params.id)
      .select()
      .single();

    if (updateErr) throw updateErr;

    return NextResponse.json({ success: true, data: updated });
  } catch (err: any) {
    console.error('[PATCH /api/conversations/:id]', err);
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 }
    );
  }
}
