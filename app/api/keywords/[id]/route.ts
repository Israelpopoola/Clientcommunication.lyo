import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '../../../../lib/utils/auth';
import { supabaseAdmin } from '../../../../lib/supabase/admin';

type Params = { params: { id: string } };

export async function PATCH(request: NextRequest, { params }: Params) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: any;
  try { body = await request.json(); } catch { return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 }); }

  const updates: Record<string, any> = {};
  if (body.keyword !== undefined) updates.keyword = body.keyword.trim().toLowerCase();
  if (body.severity !== undefined) updates.severity = body.severity;
  if (body.description !== undefined) updates.description = body.description;
  if (body.is_active !== undefined) updates.is_active = body.is_active;

  const { data, error } = await supabaseAdmin.from('flag_keywords').update(updates).eq('id', params.id).eq('firm_id', ctx.firmId).select().single();
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data });
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;
  const { error } = await supabaseAdmin.from('flag_keywords').delete().eq('id', params.id).eq('firm_id', ctx.firmId);
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data: { deleted: params.id } });
}
