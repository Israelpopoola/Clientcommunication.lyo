/**
 * app/api/qa/route.ts
 *
 * GET  /api/qa  - List preset Q&A for the firm
 * POST /api/qa  - Create a new Q&A entry
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

// ── GET: List Q&A ---------------------------------------------

export async function GET(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { searchParams } = new URL(request.url);
  const category = searchParams.get('category');
  const search   = searchParams.get('search');
  const active   = searchParams.get('active'); // 'true' | 'false' | null (all)
  const limit    = parseInt(searchParams.get('limit')  ?? '100');
  const offset   = parseInt(searchParams.get('offset') ?? '0');

  try {
    let query = supabaseAdmin
      .from('preset_qa')
      .select('*', { count: 'exact' })
      .eq('firm_id', ctx.firmId)
      .order('use_count', { ascending: false }) // most-used first
      .range(offset, offset + limit - 1);

    if (category) query = query.eq('category', category);
    if (active !== null) query = query.eq('is_active', active === 'true');
    if (search) query = query.or(`question.ilike.%${search}%,answer.ilike.%${search}%`);

    const { data, error, count } = await query;

    if (error) throw error;

    return NextResponse.json({
      success: true,
      data: { items: data, total: count, limit, offset },
    });
  } catch (err: any) {
    console.error('[GET /api/qa]', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// ── POST: Create Q&A ------------------------------------------

export async function POST(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: {
    question: string;
    answer: string;
    category?: string;
    tags?: string[];
    is_active?: boolean;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  if (!body.question?.trim() || !body.answer?.trim()) {
    return NextResponse.json(
      { success: false, error: 'question and answer are required' },
      { status: 400 }
    );
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('preset_qa')
      .insert({
        firm_id: ctx.firmId,
        question: body.question.trim(),
        answer: body.answer.trim(),
        category: body.category ?? null,
        tags: body.tags ?? [],
        is_active: body.is_active ?? true,
        created_by: ctx.userId,
      })
      .select()
      .single();

    if (error) throw error;

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err: any) {
    console.error('[POST /api/qa]', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
