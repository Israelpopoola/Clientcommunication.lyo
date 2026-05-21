import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import stripe from '@/lib/stripe';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const result = await requireFirmUser(req);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { data: firm } = await supabaseAdmin
    .from('firms')
    .select('stripe_subscription_id, subscription_status, subscription_plan')
    .eq('id', ctx.firmId)
    .single();

  if (!firm) return NextResponse.json({ success: false, error: 'Firm not found' }, { status: 404 });

  let nextBillingDate: number | null = null;

  if (firm.stripe_subscription_id) {
    try {
      const sub = await stripe.subscriptions.retrieve(firm.stripe_subscription_id);
      nextBillingDate = sub.items.data[0]?.current_period_end ?? null;
    } catch {
      // Stripe lookup failed — return DB data only
    }
  }

  return NextResponse.json({
    success: true,
    data: {
      plan: firm.subscription_plan,
      status: firm.subscription_status,
      nextBillingDate,
    },
  });
}
