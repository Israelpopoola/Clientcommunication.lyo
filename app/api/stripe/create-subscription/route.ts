// app/api/stripe/create-subscription/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import stripe, { PLANS, PlanKey } from '@/lib/stripe';

export const dynamic = 'force-dynamic';
import type Stripe from 'stripe';

export async function POST(req: NextRequest) {
  const result = await requireFirmUser(req);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: { plan?: string };
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }

  const plan = body.plan as PlanKey;
  if (!plan || !PLANS[plan]) {
    return NextResponse.json({ error: 'Invalid plan' }, { status: 400 });
  }

  // Fetch current firm data
  const { data: firm } = await supabaseAdmin
    .from('firms')
    .select('id, name, stripe_customer_id, stripe_subscription_id, subscription_status')
    .eq('id', ctx.firmId)
    .single();

  if (!firm) return NextResponse.json({ error: 'Firm not found' }, { status: 404 });

  // If already active, don't create another subscription
  if (firm.subscription_status === 'active') {
    return NextResponse.json({ error: 'Subscription already active' }, { status: 409 });
  }

  // Create or retrieve Stripe customer
  let customerId = firm.stripe_customer_id;
  if (!customerId) {
    const customer = await stripe.customers.create({
      email: ctx.profile.email,
      name: firm.name,
      metadata: { firm_id: ctx.firmId },
    });
    customerId = customer.id;
    await supabaseAdmin
      .from('firms')
      .update({ stripe_customer_id: customerId })
      .eq('id', ctx.firmId);
  }

  // Cancel any existing incomplete subscription before creating a new one
  if (firm.stripe_subscription_id) {
    try {
      const existing = await stripe.subscriptions.retrieve(firm.stripe_subscription_id);
      if (existing.status === 'incomplete') {
        await stripe.subscriptions.cancel(firm.stripe_subscription_id);
      }
    } catch (err: any) {
      if (err?.code !== 'resource_missing') throw err;
    }
  }

  // Create subscription with payment_behavior: 'default_incomplete'
  const subscription = await stripe.subscriptions.create({
    customer: customerId,
    items: [{ price: PLANS[plan].priceId }],
    payment_behavior: 'default_incomplete',
    payment_settings: { save_default_payment_method: 'on_subscription' },
    expand: ['latest_invoice.payment_intent'],
    metadata: { firm_id: ctx.firmId, plan },
  });

  if (!subscription.latest_invoice || typeof subscription.latest_invoice === 'string') {
    return NextResponse.json({ error: 'Failed to create payment intent' }, { status: 500 });
  }
  const invoice = subscription.latest_invoice as Stripe.Invoice & {
    payment_intent?: string | Stripe.PaymentIntent | null;
  };

  if (!invoice.payment_intent || typeof invoice.payment_intent === 'string') {
    return NextResponse.json({ error: 'Failed to get payment intent' }, { status: 500 });
  }
  const paymentIntent = invoice.payment_intent as Stripe.PaymentIntent;

  if (!paymentIntent.client_secret) {
    return NextResponse.json({ error: 'Failed to get client secret' }, { status: 500 });
  }

  // Store subscription ID in DB
  const { error: updateError } = await supabaseAdmin
    .from('firms')
    .update({ stripe_subscription_id: subscription.id })
    .eq('id', ctx.firmId);

  if (updateError) {
    console.error('[create-subscription] Failed to persist subscription_id:', {
      firmId: ctx.firmId,
      subscriptionId: subscription.id,
      error: updateError.message,
    });
  }

  return NextResponse.json({
    clientSecret: paymentIntent.client_secret,
    subscriptionId: subscription.id,
  });
}
