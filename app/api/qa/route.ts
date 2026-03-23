import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '../../../lib/utils/auth';
import { supabaseAdmin } from '../../../lib/supabase/admin';

export async function GET(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;
  const { searchParams } = new URL(request.url);
  const search = searchParams.get('search');
  const active = searchParams.get('active');

  try {
    let query = supabaseAdmin.from('preset_qa').select('*', { count: 'exact' }).eq('firm_id', ctx.firmId).order('use_count', { ascending: false });
    if (active !== null) query = query.eq('is_active', active === 'true');
    if (search) {
      // Escape ILIKE wildcards to prevent pattern injection
      const safeSearch = search.replace(/[%_\\]/g, '\\$&');
      query = query.or(`question.ilike.%${safeSearch}%,answer.ilike.%${safeSearch}%`);
    }
    const { data, error, count } = await query;
    if (error) throw error;
    return NextResponse.json({ success: true, data: { items: data, total: count } });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: { question: string; answer: string; category?: string; tags?: string[] };
  try { body = await request.json(); }
  catch { return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 }); }

  if (!body.question?.trim() || !body.answer?.trim()) return NextResponse.json({ success: false, error: 'question and answer are required' }, { status: 400 });

  try {
    const { data, error } = await supabaseAdmin.from('preset_qa').insert({ firm_id: ctx.firmId, question: body.question.trim(), answer: body.answer.trim(), category: body.category ?? null, tags: body.tags ?? [], created_by: ctx.userId }).select().single();
    if (error) throw error;
    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
