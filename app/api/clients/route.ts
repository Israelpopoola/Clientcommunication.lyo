import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

export async function GET(req: NextRequest) {
  const result = await requireFirmUser(req);
  if ('response' in result) return result.response;
  const { ctx } = result;

  // Get all clients for this firm with their conversation count
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select(`
      id, full_name, email, phone_number, phone_verified, created_at, updated_at
    `)
    .eq('firm_id', ctx.firmId)
    .eq('role', 'client')
    .order('updated_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Get conversation counts per client
  const clientIds = (data || []).map(c => c.id);
  let convCounts: Record<string, number> = {};
  if (clientIds.length > 0) {
    const { data: convs } = await supabaseAdmin
      .from('conversations')
      .select('client_id')
      .in('client_id', clientIds);
    for (const c of convs || []) {
      convCounts[c.client_id] = (convCounts[c.client_id] || 0) + 1;
    }
  }

  const enriched = (data || []).map(c => ({
    ...c,
    conversation_count: convCounts[c.id] || 0,
  }));

  return NextResponse.json({ data: enriched });
}
