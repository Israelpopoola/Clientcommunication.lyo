import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '../../../lib/utils/auth';
import { rateLimitStandard } from '../../../lib/rate-limit';
import { supabaseAdmin } from '../../../lib/supabase/admin';

export async function GET(request: NextRequest) {
  const result = await requireAuth(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status');
  const limit = parseInt(searchParams.get('limit') ?? '50');
  const offset = parseInt(searchParams.get('offset') ?? '0');

  try {
    let query = supabaseAdmin
      .from('conversations')
      .select('*, client:profiles!conversations_client_id_fkey(id, full_name, email)')
      .order('updated_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (ctx.profile.role === 'client') {
      query = query.eq('client_id', ctx.userId);
    } else {
      if (!ctx.firmId) return NextResponse.json({ success: false, error: 'No firm associated' }, { status: 400 });
      query = query.eq('firm_id', ctx.firmId);
    }

    if (status) query = query.eq('status', status);
    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ success: true, data: { conversations: data, limit, offset } });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const rateLimit = await rateLimitStandard(request);
  if (rateLimit) return rateLimit;

  const result = await requireAuth(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  if (ctx.profile.role !== 'client') {
    return NextResponse.json({ success: false, error: 'Only clients can create conversations' }, { status: 403 });
  }

  let body: { firm_id: string; subject?: string };
  try { body = await request.json(); }
  catch { return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 }); }

  if (!body.firm_id) return NextResponse.json({ success: false, error: 'firm_id is required' }, { status: 400 });

  try {
    // Validate firm exists and is active
    const { data: firm } = await supabaseAdmin
      .from('firms')
      .select('id, name, greeting_message')
      .eq('id', body.firm_id)
      .single();
    if (!firm) return NextResponse.json({ success: false, error: 'Firm not found' }, { status: 404 });

    const { data, error } = await supabaseAdmin
      .from('conversations')
      .insert({ firm_id: body.firm_id, client_id: ctx.userId, subject: body.subject ?? null, status: 'active' })
      .select().single();
    if (error) throw error;

    // Send Leo's opening greeting immediately (non-blocking)
    const greetingText = (firm as any).greeting_message?.trim() ||
      `Hi! I'm Leo, the AI assistant for ${(firm as any).name}. How can I help you with your tax or accounting questions today?`;
    supabaseAdmin.from('messages').insert({
      conversation_id: data.id,
      sender_type: 'ai',
      content: greetingText,
      status: 'sent',
      confidence_score: 1,
      is_flagged: false,
      source_type: 'llm_generated',
    }).then(() => {}, (err: Error) => console.error('[conversations] Failed to insert greeting:', err));

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
