import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import stripe, { PlanKey } from '@/lib/stripe';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const result = await requireFirmUser(req);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: { subscriptionId?: string };
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }

  if (!body.subscriptionId) {
    return NextResponse.json({ error: 'subscriptionId required' }, { status: 400 });
  }

  // Verify subscription belongs to this firm's customer
  const { data: firm } = await supabaseAdmin
    .from('firms')
    .select('stripe_customer_id')
    .eq('id', ctx.firmId)
    .single();

  if (!firm) return NextResponse.json({ error: 'Firm not found' }, { status: 404 });

  let subscription: Awaited<ReturnType<typeof stripe.subscriptions.retrieve>>;
  try {
    subscription = await stripe.subscriptions.retrieve(body.subscriptionId);
  } catch {
    return NextResponse.json({ error: 'Subscription not found' }, { status: 404 });
  }

  if (subscription.customer !== firm.stripe_customer_id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const isActive = subscription.status === 'active' || subscription.status === 'trialing';
  if (!isActive) {
    return NextResponse.json({ error: `Payment not confirmed (status: ${subscription.status})` }, { status: 402 });
  }

  const plan = subscription.metadata.plan as PlanKey | undefined;

  await supabaseAdmin
    .from('firms')
    .update({
      subscription_status: 'active',
      subscription_plan: plan || null,
      stripe_subscription_id: subscription.id,
    })
    .eq('id', ctx.firmId);

  return NextResponse.json({ success: true });
}
