import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '../../../../../lib/utils/auth';
import { supabaseAdmin } from '../../../../../lib/supabase/admin';

type Params = { params: { id: string } };

export async function GET(request: NextRequest, { params }: Params) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  try {
    const { data: conv } = await supabaseAdmin
      .from('conversations')
      .select('firm_id')
      .eq('id', params.id)
      .single();

    if (!conv || conv.firm_id !== ctx.firmId) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    const { data, error } = await supabaseAdmin
      .from('client_documents')
      .select('id, file_name, file_size, uploader_role, created_at')
      .eq('conversation_id', params.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return NextResponse.json({ success: true, data: data || [] });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
