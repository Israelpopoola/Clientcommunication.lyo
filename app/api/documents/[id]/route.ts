import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '../../../../lib/utils/auth';
import { supabaseAdmin } from '../../../../lib/supabase/admin';

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { data: doc } = await supabaseAdmin
    .from('documents')
    .select('id, firm_id, file_path')
    .eq('id', params.id)
    .eq('firm_id', ctx.firmId)
    .single();

  if (!doc) return NextResponse.json({ success: false, error: 'Document not found' }, { status: 404 });

  // Delete chunks
  await supabaseAdmin.from('document_chunks').delete().eq('document_id', doc.id);

  // Delete storage file (non-blocking — may not exist for IRS/synthetic docs)
  if (doc.file_path) {
    await supabaseAdmin.storage.from('documents').remove([doc.file_path]).catch(() => {});
  }

  // Delete document record
  const { error } = await supabaseAdmin.from('documents').delete().eq('id', doc.id);
  if (error) return NextResponse.json({ success: false, error: error.message }, { status: 500 });

  return NextResponse.json({ success: true });
}
