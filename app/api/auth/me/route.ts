import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '../../../../lib/utils/auth';
import { supabaseAdmin } from '../../../../lib/supabase/admin';
import { rateLimitStrict } from '../../../../lib/rate-limit';

export async function GET(request: NextRequest) {
  try {
    const limit = await rateLimitStrict(request);
    if (limit) return limit;

    const result = await requireAuth(request);
    if ('response' in result) return result.response;
    const { ctx } = result;

    let firm = null;
    if (ctx.profile.role === 'firm_user' && ctx.firmId) {
      const { data } = await supabaseAdmin
        .from('firms')
        .select('id, name, slug, confidence_threshold, approval_mode, approval_window_secs, auto_send_enabled, subscription_status, subscription_plan, stripe_subscription_id')
        .eq('id', ctx.firmId)
        .single();
      firm = data;
    }

    return NextResponse.json({ success: true, data: { user: ctx.profile, firm } });
  } catch {
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
