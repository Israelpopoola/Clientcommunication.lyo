/**
 * app/api/auth/me/route.ts
 *
 * GET /api/auth/me
 *
 * Returns the authenticated user's profile and role.
 * Use this on the frontend to determine which UI to show.
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

export async function GET(request: NextRequest) {
  const result = await requireAuth(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  // Include firm info if user is a firm_user
  let firm = null;
  if (ctx.profile.role === 'firm_user' && ctx.firmId) {
    const { data } = await supabaseAdmin
      .from('firms')
      .select('id, name, slug, confidence_threshold, approval_mode, approval_window_secs, auto_send_enabled')
      .eq('id', ctx.firmId)
      .single();
    firm = data;
  }

  return NextResponse.json({
    success: true,
    data: {
      user: ctx.profile,
      firm,
    },
  });
}
