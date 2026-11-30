import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import stripe from '@/lib/stripe';
import { APP_URL } from '@/lib/config';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const result = await requireFirmUser(req);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { data: firm } = await supabaseAdmin
    .from('firms')
    .select('stripe_customer_id')
    .eq('id', ctx.firmId)
    .single();

  if (!firm?.stripe_customer_id) {
    return NextResponse.json({ success: false, error: 'No billing account found' }, { status: 404 });
  }

  // Never trust the Origin header for redirects — it is client-controlled
  const origin = APP_URL;

  const session = await stripe.billingPortal.sessions.create({
    customer: firm.stripe_customer_id,
    return_url: `${origin}/dashboard/billing`,
  });

  return NextResponse.json({ url: session.url });
}
