import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

export async function PATCH(req: NextRequest) {
  const result = await requireFirmUser(req);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: { ids?: string[]; leo_enabled?: boolean };
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }

  if (!Array.isArray(body.ids) || body.ids.length === 0) {
    return NextResponse.json({ error: 'ids must be a non-empty array' }, { status: 400 });
  }
  if (typeof body.leo_enabled !== 'boolean') {
    return NextResponse.json({ error: 'leo_enabled must be a boolean' }, { status: 400 });
  }

  const { error, count } = await supabaseAdmin
    .from('profiles')
    .update({ leo_enabled: body.leo_enabled })
    .in('id', body.ids)
    .eq('firm_id', ctx.firmId)
    .eq('role', 'client');

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ updated: count ?? body.ids.length });
}
