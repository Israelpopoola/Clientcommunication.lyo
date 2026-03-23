import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

export async function GET(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  try {
    const { data, error } = await supabaseAdmin
      .from('client_documents')
      .select(`
        id, file_name, file_size, uploader_role, created_at, conversation_id, client_id,
        client:profiles!client_id(full_name, email),
        conversation:conversations!conversation_id(subject)
      `)
      .eq('firm_id', ctx.firmId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return NextResponse.json({ success: true, data: data || [] });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
