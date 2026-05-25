import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const result = await requireFirmUser(req);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: { leo_enabled?: boolean };
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }

  if (typeof body.leo_enabled !== 'boolean') {
    return NextResponse.json({ error: 'leo_enabled must be a boolean' }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from('profiles')
    .update({ leo_enabled: body.leo_enabled })
    .eq('id', params.id)
    .eq('firm_id', ctx.firmId)
    .eq('role', 'client')
    .select('id, leo_enabled')
    .single();

  if (error || !data) {
    return NextResponse.json({ error: error?.message || 'Not found' }, { status: 404 });
  }

  return NextResponse.json({ data });
}
