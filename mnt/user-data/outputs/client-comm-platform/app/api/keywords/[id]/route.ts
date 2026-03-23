/**
 * app/api/keywords/[id]/route.ts
 *
 * PATCH  /api/keywords/:id  - Update a keyword
 * DELETE /api/keywords/:id  - Remove a keyword
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

type Params = { params: { id: string } };

async function getKeywordForFirm(id: string, firmId: string) {
  return supabaseAdmin
    .from('flag_keywords')
    .select('*')
    .eq('id', id)
    .eq('firm_id', firmId)
    .single();
}

export async function PATCH(request: NextRequest, { params }: Params) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { data: existing } = await getKeywordForFirm(params.id, ctx.firmId);
  if (!existing) {
    return NextResponse.json({ success: false, error: 'Keyword not found' }, { status: 404 });
  }

  let body: Partial<{
    keyword: string;
    severity: 'low' | 'medium' | 'high' | 'critical';
    description: string;
    is_active: boolean;
  }>;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  const updates: Record<string, any> = {};
  if (body.keyword     !== undefined) updates.keyword     = body.keyword.trim().toLowerCase();
  if (body.severity    !== undefined) updates.severity    = body.severity;
  if (body.description !== undefined) updates.description = body.description;
  if (body.is_active   !== undefined) updates.is_active   = body.is_active;

  const { data, error } = await supabaseAdmin
    .from('flag_keywords')
    .update(updates)
    .eq('id', params.id)
    .select()
    .single();

  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  return NextResponse.json({ success: true, data });
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { data: existing } = await getKeywordForFirm(params.id, ctx.firmId);
  if (!existing) {
    return NextResponse.json({ success: false, error: 'Keyword not found' }, { status: 404 });
  }

  const { error } = await supabaseAdmin.from('flag_keywords').delete().eq('id', params.id);
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });

  return NextResponse.json({ success: true, data: { deleted: params.id } });
}
