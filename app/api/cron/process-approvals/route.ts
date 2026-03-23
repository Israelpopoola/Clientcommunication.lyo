import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabase/admin';
import { processApprovalDeadline } from '../../../../lib/automation/decision';
import { timingSafeEqual, createHash } from 'crypto';

function constantTimeEqual(a: string, b: string): boolean {
  try {
    // Hash both to ensure equal length before comparison
    const ha = createHash('sha256').update(a).digest();
    const hb = createHash('sha256').update(b).digest();
    return timingSafeEqual(ha, hb);
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  // Only accept secret via header — never via query parameter (query params appear in logs)
  const secret = request.headers.get('x-cron-secret');
  const expected = process.env.CRON_SECRET;

  if (!secret || !expected || !constantTimeEqual(secret, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { data: expiredMessages } = await supabaseAdmin
      .from('messages')
      .select('id')
      .eq('status', 'pending_approval')
      .not('approval_deadline', 'is', null)
      .lte('approval_deadline', new Date().toISOString())
      .limit(50);

    if (!expiredMessages || expiredMessages.length === 0) {
      return NextResponse.json({ success: true, processed: 0 });
    }

    const results = await Promise.allSettled(expiredMessages.map((msg) => processApprovalDeadline(msg.id)));
    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    return NextResponse.json({ success: true, processed: succeeded, total: expiredMessages.length });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
