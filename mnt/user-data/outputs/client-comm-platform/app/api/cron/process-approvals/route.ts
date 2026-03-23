/**
 * app/api/cron/process-approvals/route.ts
 *
 * GET /api/cron/process-approvals
 *
 * Cron job that processes messages whose approval window has expired.
 * Should be called every 30 seconds or 1 minute via Vercel Cron.
 *
 * Configure in vercel.json:
 * {
 *   "crons": [{ "path": "/api/cron/process-approvals", "schedule": "* * * * *" }]
 * }
 *
 * Protected by CRON_SECRET env var — set this in Vercel project settings.
 */

import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { processApprovalDeadline } from '@/lib/automation/decision';

export async function GET(request: NextRequest) {
  // Verify the cron secret
  const secret = request.headers.get('x-cron-secret') ??
    new URL(request.url).searchParams.get('secret');

  if (secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    // Find all messages in pending_approval with expired deadlines
    const { data: expiredMessages, error } = await supabaseAdmin
      .from('messages')
      .select('id, conversation_id, approval_deadline')
      .eq('status', 'pending_approval')
      .not('approval_deadline', 'is', null)
      .lte('approval_deadline', new Date().toISOString())
      .limit(50); // Process in batches to avoid timeout

    if (error) throw error;

    if (!expiredMessages || expiredMessages.length === 0) {
      return NextResponse.json({ success: true, processed: 0 });
    }

    // Process each expired message
    const results = await Promise.allSettled(
      expiredMessages.map((msg) => processApprovalDeadline(msg.id))
    );

    const succeeded = results.filter((r) => r.status === 'fulfilled').length;
    const failed    = results.filter((r) => r.status === 'rejected').length;

    console.log(`[cron/process-approvals] Processed ${succeeded} messages, ${failed} failed`);

    return NextResponse.json({
      success: true,
      processed: succeeded,
      failed,
      total: expiredMessages.length,
    });
  } catch (err: any) {
    console.error('[cron/process-approvals]', err);
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
