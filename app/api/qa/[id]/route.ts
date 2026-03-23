import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '../../../../lib/utils/auth';
import { supabaseAdmin } from '../../../../lib/supabase/admin';

type Params = { params: { id: string } };

async function getQA(id: string, firmId: string) {
  return supabaseAdmin.from('preset_qa').select('*').eq('id', id).eq('firm_id', firmId).single();
}

export async function GET(request: NextRequest, { params }: Params) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;
  const { data, error } = await getQA(params.id, ctx.firmId);
  if (error || !data) return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });
  return NextResponse.json({ success: true, data });
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;
  const { data: existing } = await getQA(params.id, ctx.firmId);
  if (!existing) return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });

  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 }); }

  const updates: Record<string, any> = {};
  if (body.question !== undefined) updates.question = body.question.trim();
  if (body.answer !== undefined) updates.answer = body.answer.trim();
  if (body.category !== undefined) updates.category = body.category;
  if (body.tags !== undefined) updates.tags = body.tags;
  if (body.is_active !== undefined) updates.is_active = body.is_active;

  const { data, error } = await supabaseAdmin.from('preset_qa').update(updates).eq('id', params.id).select().single();
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data });
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;
  const { data: existing } = await getQA(params.id, ctx.firmId);
  if (!existing) return NextResponse.json({ success: false, error: 'Not found' }, { status: 404 });
  const { error } = await supabaseAdmin.from('preset_qa').delete().eq('id', params.id);
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data: { deleted: params.id } });
}
