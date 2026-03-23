import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/utils/auth';
import { supabaseAdmin } from '../../../../lib/supabase/admin';

type Params = { params: { id: string } };

export async function GET(request: NextRequest, { params }: Params) {
  const result = await requireAuth(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  try {
    const { data: conversation, error } = await supabaseAdmin
      .from('conversations')
      .select('*, client:profiles!conversations_client_id_fkey(id, full_name, email, avatar_url), messages(id, sender_type, content, confidence_score, is_flagged, flag_reason, source_type, status, approval_deadline, edited_content, created_at)')
      .eq('id', params.id)
      .single();

    if (error || !conversation) return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });

    const isOwner = conversation.client_id === ctx.userId;
    const isFirmMember = ctx.profile.role === 'firm_user' && conversation.firm_id === ctx.firmId;
    if (!isOwner && !isFirmMember) return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });

    // Count linked documents
    const { count: documentsCount } = await supabaseAdmin
      .from('client_documents')
      .select('*', { count: 'exact', head: true })
      .eq('conversation_id', params.id);

    return NextResponse.json({ success: true, data: { ...conversation, documents_count: documentsCount ?? 0 } });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const result = await requireAuth(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: { status?: string; take_over?: boolean; escalate_to?: string[] };
  try { body = await request.json(); }
  catch { return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 }); }

  try {
    const { data: conv, error: fetchErr } = await supabaseAdmin.from('conversations').select('*').eq('id', params.id).single();
    if (fetchErr || !conv) return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });

    const isFirmMember = ctx.profile.role === 'firm_user' && conv.firm_id === ctx.firmId;
    if (!isFirmMember) return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });

    const updates: Record<string, any> = {};
    if (body.status) { updates.status = body.status; if (body.status === 'resolved') updates.resolved_at = new Date().toISOString(); }
    if (body.take_over) { updates.status = 'taken_over'; updates.taken_over_by = ctx.userId; updates.taken_over_at = new Date().toISOString(); }
    if (body.escalate_to) { updates.escalated_to = body.escalate_to; updates.escalated_at = new Date().toISOString(); updates.status = 'pending_review'; }

    const { data, error } = await supabaseAdmin.from('conversations').update(updates).eq('id', params.id).select().single();
    if (error) throw error;
    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const result = await requireAuth(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  if (ctx.profile.role !== 'firm_user') {
    return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const { data: conv, error: fetchErr } = await supabaseAdmin
      .from('conversations')
      .select('id, firm_id')
      .eq('id', params.id)
      .single();

    if (fetchErr || !conv) return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });

    const isFirmMember = conv.firm_id === ctx.firmId;
    if (!isFirmMember) return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });

    // Fetch storage paths for cleanup
    const { data: docs } = await supabaseAdmin
      .from('client_documents')
      .select('storage_path')
      .eq('conversation_id', params.id);

    // Delete files from storage
    if (docs && docs.length > 0) {
      await supabaseAdmin.storage
        .from('client-documents')
        .remove(docs.map((d: any) => d.storage_path));
    }

    // Delete related records explicitly (in case FK cascade is not set)
    await supabaseAdmin.from('client_documents').delete().eq('conversation_id', params.id);
    await supabaseAdmin.from('messages').delete().eq('conversation_id', params.id);
    await supabaseAdmin.from('conversations').delete().eq('id', params.id);

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
