import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '../../../lib/utils/auth';
import { supabaseAdmin } from '../../../lib/supabase/admin';

export async function GET(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;
  const { data, error } = await supabaseAdmin.from('firms').select('*').eq('id', ctx.firmId).single();
  if (error || !data) return NextResponse.json({ success: false, error: 'Firm not found' }, { status: 404 });
  return NextResponse.json({ success: true, data });
}

export async function PATCH(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 }); }

  if (body.confidence_threshold !== undefined && (body.confidence_threshold < 0 || body.confidence_threshold > 1)) {
    return NextResponse.json({ success: false, error: 'confidence_threshold must be between 0 and 1' }, { status: 400 });
  }

  const allowedFields = ['name', 'confidence_threshold', 'approval_mode', 'approval_window_secs', 'auto_send_enabled', 'avg_manual_response_mins', 'greeting_message'];
  const updates: Record<string, any> = {};
  for (const field of allowedFields) { if (body[field] !== undefined) updates[field] = body[field]; }

  const { data, error } = await supabaseAdmin.from('firms').update(updates).eq('id', ctx.firmId).select().single();
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data });
}
