/**
 * app/api/keywords/route.ts
 *
 * GET  /api/keywords  - List flag keywords for the firm
 * POST /api/keywords  - Add a new flag keyword
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

export async function GET(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { searchParams } = new URL(request.url);
  const severity = searchParams.get('severity');
  const active   = searchParams.get('active');

  try {
    let query = supabaseAdmin
      .from('flag_keywords')
      .select('*')
      .eq('firm_id', ctx.firmId)
      .order('severity', { ascending: false })
      .order('keyword', { ascending: true });

    if (severity) query = query.eq('severity', severity);
    if (active !== null) query = query.eq('is_active', active === 'true');

    const { data, error } = await query;
    if (error) throw error;

    return NextResponse.json({ success: true, data });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: {
    keyword: string;
    severity?: 'low' | 'medium' | 'high' | 'critical';
    description?: string;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  if (!body.keyword?.trim()) {
    return NextResponse.json({ success: false, error: 'keyword is required' }, { status: 400 });
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('flag_keywords')
      .insert({
        firm_id: ctx.firmId,
        keyword: body.keyword.trim().toLowerCase(),
        severity: body.severity ?? 'medium',
        description: body.description ?? null,
        created_by: ctx.userId,
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') { // unique violation
        return NextResponse.json(
          { success: false, error: 'This keyword already exists for your firm' },
          { status: 409 }
        );
      }
      throw error;
    }

    return NextResponse.json({ success: true, data }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
