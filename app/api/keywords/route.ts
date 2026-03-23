import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '../../../lib/utils/auth';
import { supabaseAdmin } from '../../../lib/supabase/admin';

export async function GET(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;
  const { data, error } = await supabaseAdmin.from('flag_keywords').select('*').eq('firm_id', ctx.firmId).order('severity', { ascending: false });
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data });
}

export async function POST(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: { keyword: string; severity?: string; description?: string };
  try { body = await request.json(); } catch { return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 }); }
  if (!body.keyword?.trim()) return NextResponse.json({ success: false, error: 'keyword is required' }, { status: 400 });

  const { data, error } = await supabaseAdmin.from('flag_keywords').insert({ firm_id: ctx.firmId, keyword: body.keyword.trim().toLowerCase(), severity: body.severity ?? 'medium', description: body.description ?? null, created_by: ctx.userId }).select().single();
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: error.code === '23505' ? 409 : 500 });
  return NextResponse.json({ success: true, data }, { status: 201 });
}
