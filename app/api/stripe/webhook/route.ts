import { NextRequest, NextResponse } from 'next/server';
import stripe from '@/lib/stripe';
import { supabaseAdmin } from '@/lib/supabase/admin';
import type Stripe from 'stripe';

export const dynamic = 'force-dynamic';

export const runtime = 'nodejs';

async function updateFirmByCustomer(customerId: string, update: Record<string, unknown>) {
  await supabaseAdmin
    .from('firms')
    .update(update)
    .eq('stripe_customer_id', customerId);
}

export async function POST(req: NextRequest) {
  const sig = req.headers.get('stripe-signature');
  if (!sig) return NextResponse.json({ error: 'Missing signature' }, { status: 400 });

  let event: Stripe.Event;
  try {
    const body = await req.text();
    event = stripe.webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET!);
  } catch (err: any) {
    return NextResponse.json({ error: `Webhook error: ${err.message}` }, { status: 400 });
  }

  const obj = event.data.object as any;

  switch (event.type) {
    case 'invoice.paid': {
      try {
        const sub = await stripe.subscriptions.retrieve(obj.subscription);
        const plan = sub.metadata.plan;
        await updateFirmByCustomer(obj.customer, {
          subscription_status: 'active',
          subscription_plan: plan || null,
          stripe_subscription_id: obj.subscription,
        });
      } catch (err) {
        console.error('[webhook] Failed to process invoice.paid:', err);
      }
      break;
    }

    case 'invoice.payment_failed': {
      await updateFirmByCustomer(obj.customer, { subscription_status: 'past_due' });
      break;
    }

    case 'customer.subscription.deleted': {
      await updateFirmByCustomer(obj.customer, {
        subscription_status: 'canceled',
        stripe_subscription_id: null,
      });
      break;
    }

    case 'customer.subscription.updated': {
      const status = obj.status === 'active' ? 'active'
        : obj.status === 'past_due' ? 'past_due'
        : obj.status === 'canceled' ? 'canceled'
        : 'inactive';
      await updateFirmByCustomer(obj.customer, { subscription_status: status });
      break;
    }
  }

  return NextResponse.json({ received: true });
}
