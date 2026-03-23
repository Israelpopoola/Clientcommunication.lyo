/**
 * app/api/qa/[id]/route.ts
 *
 * GET    /api/qa/:id  - Get single Q&A entry
 * PATCH  /api/qa/:id  - Update Q&A entry
 * DELETE /api/qa/:id  - Delete Q&A entry
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

type Params = { params: { id: string } };

// ── Shared: verify Q&A belongs to firm -----------------------

async function getQAForFirm(id: string, firmId: string) {
  const { data, error } = await supabaseAdmin
    .from('preset_qa')
    .select('*')
    .eq('id', id)
    .eq('firm_id', firmId)
    .single();
  return { data, error };
}

// ── GET -------------------------------------------------------

export async function GET(request: NextRequest, { params }: Params) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { data, error } = await getQAForFirm(params.id, ctx.firmId);

  if (error || !data) {
    return NextResponse.json({ success: false, error: 'Q&A entry not found' }, { status: 404 });
  }

  return NextResponse.json({ success: true, data });
}

// ── PATCH -----------------------------------------------------

export async function PATCH(request: NextRequest, { params }: Params) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  // Verify ownership first
  const { data: existing } = await getQAForFirm(params.id, ctx.firmId);
  if (!existing) {
    return NextResponse.json({ success: false, error: 'Q&A entry not found' }, { status: 404 });
  }

  let body: Partial<{
    question: string;
    answer: string;
    category: string;
    tags: string[];
    is_active: boolean;
  }>;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  // Only update provided fields
  const updates: Record<string, any> = {};
  if (body.question  !== undefined) updates.question  = body.question.trim();
  if (body.answer    !== undefined) updates.answer    = body.answer.trim();
  if (body.category  !== undefined) updates.category  = body.category;
  if (body.tags      !== undefined) updates.tags      = body.tags;
  if (body.is_active !== undefined) updates.is_active = body.is_active;

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ success: false, error: 'No fields to update' }, { status: 400 });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('preset_qa')
      .update(updates)
      .eq('id', params.id)
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// ── DELETE ----------------------------------------------------

export async function DELETE(request: NextRequest, { params }: Params) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { data: existing } = await getQAForFirm(params.id, ctx.firmId);
  if (!existing) {
    return NextResponse.json({ success: false, error: 'Q&A entry not found' }, { status: 404 });
  }

  const { error } = await supabaseAdmin
    .from('preset_qa')
    .delete()
    .eq('id', params.id);

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, data: { deleted: params.id } });
}
