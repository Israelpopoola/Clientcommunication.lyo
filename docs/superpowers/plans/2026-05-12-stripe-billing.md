# Stripe Billing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Stripe subscription billing to the signup flow, gate dashboard access until payment, and add a /dashboard/billing management page.

**Architecture:** After a firm completes the 3-step signup, they are redirected to `/pay` (a new standalone page) to select a plan and enter card details via Stripe Elements. The firm row is created with `subscription_status: 'inactive'` by default; a successful payment flips it to `'active'`. Every login and the dashboard layout checks this status and redirects inactive firms back to `/pay`. A `/dashboard/billing` page lets the firm owner view their plan and open the Stripe Customer Portal.

**Tech Stack:** `stripe` (Node SDK, server-side), `@stripe/stripe-js` + `@stripe/react-stripe-js` (client-side Elements), Next.js 14 App Router, Supabase, existing cookie-based auth.

---

## Environment Variables (reference only — set manually in Vercel)

```
STRIPE_SECRET_KEY=sk_live_...
STRIPE_PUBLISHABLE_KEY=pk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_STARTER=price_...   # $149/month
STRIPE_PRICE_GROWTH=price_...    # $299/month
STRIPE_PRICE_PRO=price_...       # $499/month
```

---

## File Map

| Action | Path |
|--------|------|
| Create | `supabase/migrations/006_stripe_fields.sql` |
| Create | `lib/stripe.ts` |
| Create | `app/pay/page.tsx` |
| Create | `app/api/stripe/create-subscription/route.ts` |
| Create | `app/api/stripe/activate-subscription/route.ts` |
| Create | `app/api/stripe/webhook/route.ts` |
| Create | `app/api/stripe/portal/route.ts` |
| Create | `app/dashboard/billing/page.tsx` |
| Modify | `components/SignupForm.tsx` — redirect to `/pay` instead of `/dashboard` |
| Modify | `app/login/page.tsx` — redirect to `/pay` if subscription inactive |
| Modify | `app/api/auth/me/route.ts` — include `subscription_status` + `subscription_plan` in firm |
| Modify | `app/dashboard/layout.tsx` — gate on subscription_status + add Billing nav link |
| Modify | `middleware.ts` — add `/api/stripe/webhook` to public paths, `/api/stripe` to protected paths |

---

## Task 1: Install Stripe packages

**Files:**
- Modify: `package.json` (via npm install)

- [ ] **Step 1: Install server and client packages**

```bash
npm install stripe @stripe/stripe-js @stripe/react-stripe-js
```

Expected: packages added to `node_modules`, `package.json` updated with three new deps.

- [ ] **Step 2: Verify install**

```bash
node -e "require('stripe'); console.log('stripe ok')"
```

Expected output: `stripe ok`

- [ ] **Step 3: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: install stripe and @stripe/react-stripe-js"
```

---

## Task 2: Database migration — add Stripe columns to firms

**Files:**
- Create: `supabase/migrations/006_stripe_fields.sql`

- [ ] **Step 1: Create migration file**

```sql
-- supabase/migrations/006_stripe_fields.sql
ALTER TABLE firms
  ADD COLUMN IF NOT EXISTS stripe_customer_id     TEXT,
  ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT,
  ADD COLUMN IF NOT EXISTS subscription_status    TEXT NOT NULL DEFAULT 'inactive',
  ADD COLUMN IF NOT EXISTS subscription_plan      TEXT;

COMMENT ON COLUMN firms.subscription_status IS 'inactive | active | past_due | canceled';
COMMENT ON COLUMN firms.subscription_plan   IS 'starter | growth | pro';
```

- [ ] **Step 2: Apply migration**

```bash
npx supabase db push
```

Expected: migration applied, no errors. If Supabase CLI isn't available, run the SQL directly in the Supabase dashboard SQL editor.

- [ ] **Step 3: Verify columns exist**

Run in Supabase SQL editor:
```sql
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_name = 'firms'
  AND column_name IN ('stripe_customer_id','stripe_subscription_id','subscription_status','subscription_plan');
```

Expected: 4 rows returned with correct types.

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/006_stripe_fields.sql
git commit -m "feat: add stripe billing columns to firms table"
```

---

## Task 3: Stripe server singleton

**Files:**
- Create: `lib/stripe.ts`

- [ ] **Step 1: Create Stripe singleton**

```typescript
// lib/stripe.ts
import Stripe from 'stripe';

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
  apiVersion: '2024-04-10',
});

export default stripe;

export const PLANS = {
  starter: {
    label: 'Starter',
    price: 149,
    priceId: process.env.STRIPE_PRICE_STARTER!,
    features: ['Up to 50 clients', 'AI-powered messaging', 'WhatsApp & SMS'],
  },
  growth: {
    label: 'Growth',
    price: 299,
    priceId: process.env.STRIPE_PRICE_GROWTH!,
    features: ['Up to 200 clients', 'All Starter features', 'Priority support'],
  },
  pro: {
    label: 'Pro',
    price: 499,
    priceId: process.env.STRIPE_PRICE_PRO!,
    features: ['Unlimited clients', 'All Growth features', 'Dedicated onboarding'],
  },
} as const;

export type PlanKey = keyof typeof PLANS;
```

- [ ] **Step 2: Commit**

```bash
git add lib/stripe.ts
git commit -m "feat: add stripe singleton and plan config"
```

---

## Task 4: Update middleware — add Stripe routes

**Files:**
- Modify: `middleware.ts`

- [ ] **Step 1: Read current middleware**

Open `middleware.ts` and locate `PUBLIC_PATHS` and `PROTECTED_API_PREFIXES`.

- [ ] **Step 2: Update middleware**

Replace the `PUBLIC_PATHS` and `PROTECTED_API_PREFIXES` arrays:

```typescript
const PUBLIC_PATHS = [
  '/api/auth',
  '/api/cron',
  '/api/whatsapp',
  '/api/stripe/webhook', // Stripe sends raw body — must be public
  '/_next',
  '/favicon.ico',
];

const PROTECTED_API_PREFIXES = [
  '/api/conversations',
  '/api/messages',
  '/api/qa',
  '/api/keywords',
  '/api/documents',
  '/api/metrics',
  '/api/settings',
  '/api/irs',
  '/api/portal',
  '/api/clients',
  '/api/stripe', // all stripe routes except /webhook above
];
```

- [ ] **Step 3: Commit**

```bash
git add middleware.ts
git commit -m "feat: add stripe routes to middleware guards"
```

---

## Task 5: Update /api/auth/me to expose subscription fields

**Files:**
- Modify: `app/api/auth/me/route.ts`

- [ ] **Step 1: Update the firm select query**

In `app/api/auth/me/route.ts`, find this line:
```typescript
.select('id, name, slug, confidence_threshold, approval_mode, approval_window_secs, auto_send_enabled')
```

Replace with:
```typescript
.select('id, name, slug, confidence_threshold, approval_mode, approval_window_secs, auto_send_enabled, subscription_status, subscription_plan, stripe_subscription_id')
```

- [ ] **Step 2: Commit**

```bash
git add app/api/auth/me/route.ts
git commit -m "feat: include stripe subscription fields in /api/auth/me response"
```

---

## Task 6: API route — create Stripe subscription

**Files:**
- Create: `app/api/stripe/create-subscription/route.ts`

- [ ] **Step 1: Create route**

```typescript
// app/api/stripe/create-subscription/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import stripe, { PLANS, PlanKey } from '@/lib/stripe';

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
    } catch {
      // Subscription may not exist in Stripe — continue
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

  const invoice = subscription.latest_invoice as Stripe.Invoice;
  const paymentIntent = invoice.payment_intent as Stripe.PaymentIntent;

  if (!paymentIntent?.client_secret) {
    return NextResponse.json({ error: 'Failed to get payment intent' }, { status: 500 });
  }

  // Store subscription ID in DB
  await supabaseAdmin
    .from('firms')
    .update({ stripe_subscription_id: subscription.id })
    .eq('id', ctx.firmId);

  return NextResponse.json({
    clientSecret: paymentIntent.client_secret,
    subscriptionId: subscription.id,
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/stripe/create-subscription/route.ts
git commit -m "feat: add POST /api/stripe/create-subscription route"
```

---

## Task 7: API route — activate subscription after payment

**Files:**
- Create: `app/api/stripe/activate-subscription/route.ts`

- [ ] **Step 1: Create route**

```typescript
// app/api/stripe/activate-subscription/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import stripe, { PlanKey } from '@/lib/stripe';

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

  const subscription = await stripe.subscriptions.retrieve(body.subscriptionId);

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
```

- [ ] **Step 2: Commit**

```bash
git add app/api/stripe/activate-subscription/route.ts
git commit -m "feat: add POST /api/stripe/activate-subscription route"
```

---

## Task 8: API route — Stripe webhook

**Files:**
- Create: `app/api/stripe/webhook/route.ts`

- [ ] **Step 1: Create route**

```typescript
// app/api/stripe/webhook/route.ts
import { NextRequest, NextResponse } from 'next/server';
import stripe from '@/lib/stripe';
import { supabaseAdmin } from '@/lib/supabase/admin';
import type Stripe from 'stripe';

// Stripe requires raw body for signature verification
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
      const sub = await stripe.subscriptions.retrieve(obj.subscription);
      const plan = sub.metadata.plan;
      await updateFirmByCustomer(obj.customer, {
        subscription_status: 'active',
        subscription_plan: plan || null,
        stripe_subscription_id: obj.subscription,
      });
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
```

- [ ] **Step 2: Commit**

```bash
git add app/api/stripe/webhook/route.ts
git commit -m "feat: add Stripe webhook handler"
```

---

## Task 9: API route — Stripe Customer Portal

**Files:**
- Create: `app/api/stripe/portal/route.ts`

- [ ] **Step 1: Create route**

```typescript
// app/api/stripe/portal/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import stripe from '@/lib/stripe';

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
    return NextResponse.json({ error: 'No billing account found' }, { status: 404 });
  }

  const origin = req.headers.get('origin') || 'https://lyocc.com';

  const session = await stripe.billingPortal.sessions.create({
    customer: firm.stripe_customer_id,
    return_url: `${origin}/dashboard/billing`,
  });

  return NextResponse.json({ url: session.url });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/stripe/portal/route.ts
git commit -m "feat: add POST /api/stripe/portal route"
```

---

## Task 10: Update SignupForm — redirect to /pay after signup

**Files:**
- Modify: `components/SignupForm.tsx`

- [ ] **Step 1: Update redirect in handleSubmit**

In `components/SignupForm.tsx`, find the `handleSubmit` function. Locate this block:

```typescript
      if (data.autoLoginFailed) {
        router.replace('/login?welcome=1');
        return;
      }

      const me = await apiFetch('/api/auth/me');
      storeUser(me.data.user);
      router.replace('/dashboard');
```

Replace with:

```typescript
      if (data.autoLoginFailed) {
        router.replace('/login?welcome=1');
        return;
      }

      const me = await apiFetch('/api/auth/me');
      storeUser(me.data.user);
      router.replace('/pay');
```

- [ ] **Step 2: Commit**

```bash
git add components/SignupForm.tsx
git commit -m "feat: redirect to /pay after successful signup"
```

---

## Task 11: Update login page — redirect inactive firms to /pay

**Files:**
- Modify: `app/login/page.tsx`

- [ ] **Step 1: Update handleSubmit in login page**

In `app/login/page.tsx`, find the `handleSubmit` function. Locate:

```typescript
      await signIn(email, password);
      const me = await apiFetch('/api/auth/me');
      storeUser(me.data.user);
      router.replace('/dashboard');
```

Replace with:

```typescript
      await signIn(email, password);
      const me = await apiFetch('/api/auth/me');
      storeUser(me.data.user);
      const firm = me.data.firm;
      if (firm && firm.subscription_status !== 'active') {
        router.replace('/pay');
      } else {
        router.replace('/dashboard');
      }
```

- [ ] **Step 2: Commit**

```bash
git add app/login/page.tsx
git commit -m "feat: redirect firm users with inactive subscription to /pay on login"
```

---

## Task 12: Create /pay page

**Files:**
- Create: `app/pay/page.tsx`

This is a standalone page (no dashboard layout). It handles plan selection, creates the subscription via API, and confirms payment with Stripe Elements.

- [ ] **Step 1: Create the payment page**

```typescript
// app/pay/page.tsx
'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { loadStripe } from '@stripe/stripe-js';
import {
  Elements,
  CardElement,
  useStripe,
  useElements,
} from '@stripe/react-stripe-js';
import { apiFetch, getStoredUser, storeUser } from '@/lib/auth-client';

const stripePromise = loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!);

const PLANS = [
  { key: 'starter', label: 'Starter', price: 149, features: ['Up to 50 clients', 'AI messaging', 'WhatsApp & SMS'] },
  { key: 'growth',  label: 'Growth',  price: 299, features: ['Up to 200 clients', 'All Starter features', 'Priority support'] },
  { key: 'pro',     label: 'Pro',     price: 499, features: ['Unlimited clients', 'All Growth features', 'Dedicated onboarding'] },
] as const;

type PlanKey = typeof PLANS[number]['key'];

const S = {
  page: {
    minHeight: '100vh', background: 'var(--bg)',
    display: 'flex', flexDirection: 'column' as const,
    alignItems: 'center', justifyContent: 'center',
    fontFamily: "'Inter', sans-serif", padding: '40px 24px',
  },
  wordmark: {
    fontFamily: "'Newsreader', serif", fontStyle: 'italic' as const,
    fontSize: 22, color: 'var(--text)', letterSpacing: '-0.01em', marginBottom: 48,
  },
  card: { width: '100%', maxWidth: 560 },
  headline: {
    fontFamily: "'Newsreader', serif", fontStyle: 'italic' as const,
    fontSize: 34, fontWeight: 400, color: 'var(--text)',
    lineHeight: 1.15, marginBottom: 8,
  },
  sub: { fontSize: 13, color: 'var(--text-2)', marginBottom: 36 },
  planGrid: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 32 },
  planCard: (selected: boolean): React.CSSProperties => ({
    padding: '18px 16px', border: selected ? '2px solid var(--text)' : '1px solid var(--border)',
    borderRadius: 10, cursor: 'pointer', background: selected ? 'var(--bg-active)' : 'white',
    transition: 'border-color 0.15s, background 0.15s',
  }),
  planLabel: { fontSize: 13, fontWeight: 600, color: 'var(--text)', marginBottom: 4 },
  planPrice: { fontSize: 22, fontWeight: 700, color: 'var(--text)', letterSpacing: '-0.02em' },
  planFeature: { fontSize: 11, color: 'var(--text-3)', marginTop: 2 },
  cardWrap: {
    padding: '14px 12px', border: '1px solid var(--border-2)',
    borderRadius: 8, marginBottom: 20, background: 'white',
  },
  error: {
    marginBottom: 16, padding: '10px 14px',
    background: 'rgba(159,64,61,0.06)', border: '1px solid rgba(159,64,61,0.2)',
    fontSize: 12, color: '#9f403d',
  },
  btn: {
    width: '100%', padding: '14px', background: 'var(--text)', color: 'var(--bg)',
    border: 'none', fontSize: 11, fontFamily: "'Inter', sans-serif",
    fontWeight: 500, letterSpacing: '0.12em', textTransform: 'uppercase' as const,
    cursor: 'pointer', transition: 'opacity 0.2s',
  },
};

function CheckoutForm({ selectedPlan, onSuccess }: { selectedPlan: PlanKey; onSuccess: () => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [clientSecret, setClientSecret] = useState('');
  const [subscriptionId, setSubscriptionId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [phase, setPhase] = useState<'idle' | 'ready'>('idle');

  useEffect(() => {
    setClientSecret('');
    setSubscriptionId('');
    setPhase('idle');
    setError('');
  }, [selectedPlan]);

  async function handleGetStarted() {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch('/api/stripe/create-subscription', {
        method: 'POST',
        body: JSON.stringify({ plan: selectedPlan }),
      });
      setClientSecret(data.clientSecret);
      setSubscriptionId(data.subscriptionId);
      setPhase('ready');
    } catch (err: any) {
      setError(err.message || 'Failed to set up payment');
    } finally {
      setLoading(false);
    }
  }

  async function handlePay(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements || !clientSecret) return;
    setLoading(true);
    setError('');

    const cardElement = elements.getElement(CardElement);
    if (!cardElement) return;

    const { error: stripeError, paymentIntent } = await stripe.confirmCardPayment(clientSecret, {
      payment_method: { card: cardElement },
    });

    if (stripeError) {
      setError(stripeError.message || 'Payment failed');
      setLoading(false);
      return;
    }

    if (paymentIntent?.status === 'succeeded') {
      try {
        await apiFetch('/api/stripe/activate-subscription', {
          method: 'POST',
          body: JSON.stringify({ subscriptionId }),
        });
        // Refresh stored user so billing page shows correct status
        const me = await apiFetch('/api/auth/me');
        storeUser(me.data.user);
        onSuccess();
      } catch (err: any) {
        setError(err.message || 'Payment confirmed but activation failed — please contact support');
      }
    } else {
      setError('Payment was not completed. Please try again.');
    }
    setLoading(false);
  }

  if (phase === 'idle') {
    return (
      <button
        onClick={handleGetStarted}
        disabled={loading}
        style={{ ...S.btn, opacity: loading ? 0.5 : 1 }}
      >
        {loading ? 'Setting up…' : 'Continue to Payment'}
      </button>
    );
  }

  return (
    <form onSubmit={handlePay}>
      <div style={S.cardWrap}>
        <CardElement options={{
          style: {
            base: { fontSize: '14px', color: '#1a1a1a', fontFamily: "'Inter', sans-serif", '::placeholder': { color: '#aaa' } },
          },
        }} />
      </div>
      {error && <div style={S.error}>{error}</div>}
      <button
        type="submit"
        disabled={loading || !stripe}
        style={{ ...S.btn, opacity: loading ? 0.5 : 1 }}
      >
        {loading ? 'Processing…' : 'Pay Now'}
      </button>
    </form>
  );
}

export default function PayPage() {
  const router = useRouter();
  const [selectedPlan, setSelectedPlan] = useState<PlanKey>('growth');
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const user = getStoredUser();
    if (!user || user.role === 'client') {
      router.replace('/login');
      return;
    }
    apiFetch('/api/auth/me').then(me => {
      storeUser(me.data.user);
      if (me.data.firm?.subscription_status === 'active') {
        router.replace('/dashboard');
      } else {
        setChecking(false);
      }
    }).catch(() => {
      router.replace('/login');
    });
  }, []);

  function handleSuccess() {
    router.replace('/dashboard');
  }

  if (checking) return null;

  return (
    <div style={S.page}>
      <div style={S.wordmark}>Ly&#333; CC</div>
      <div style={S.card}>
        <h1 style={S.headline}>Choose your plan.</h1>
        <p style={S.sub}>Start your subscription to activate your firm account.</p>

        <div style={S.planGrid}>
          {PLANS.map(plan => (
            <div
              key={plan.key}
              style={S.planCard(selectedPlan === plan.key)}
              onClick={() => setSelectedPlan(plan.key)}
            >
              <div style={S.planLabel}>{plan.label}</div>
              <div style={S.planPrice}>${plan.price}<span style={{ fontSize: 12, fontWeight: 400, color: 'var(--text-3)' }}>/mo</span></div>
              <div style={{ marginTop: 10 }}>
                {plan.features.map(f => (
                  <div key={f} style={S.planFeature}>· {f}</div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <Elements stripe={stripePromise}>
          <CheckoutForm selectedPlan={selectedPlan} onSuccess={handleSuccess} />
        </Elements>

        <p style={{ marginTop: 16, fontSize: 11, color: 'var(--text-4)', textAlign: 'center' as const }}>
          Secured by Stripe · Cancel anytime
        </p>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Add NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY to env**

Add to `.env.local` for local dev (reference only — set in Vercel manually):
```
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_...
```

- [ ] **Step 3: Commit**

```bash
git add app/pay/page.tsx
git commit -m "feat: add /pay page with plan selection and Stripe Elements"
```

---

## Task 13: Update dashboard layout — subscription gate + Billing nav

**Files:**
- Modify: `app/dashboard/layout.tsx`

- [ ] **Step 1: Update NAV array to include Billing**

In `app/dashboard/layout.tsx`, find the `NAV` array and add the Billing entry before Settings:

```typescript
const NAV = [
  { href: '/dashboard', label: 'Overview', icon: '▦' },
  { href: '/dashboard/conversations', label: 'Conversations', icon: '≡', countKey: 'pending' },
  { href: '/dashboard/documents', label: 'Documents', icon: '⊞' },
  { href: '/dashboard/knowledge', label: 'Knowledge Base', icon: '◈' },
  { href: '/dashboard/clients', label: 'Clients', icon: '◎' },
  { href: '/dashboard/keywords', label: 'Keywords', icon: '⚑' },
  { href: '/dashboard/billing', label: 'Billing', icon: '◉' },
  { href: '/dashboard/settings', label: 'Settings', icon: '⊙' },
];
```

- [ ] **Step 2: Add subscription gate to useEffect**

In `app/dashboard/layout.tsx`, find the useEffect that checks the user:

```typescript
  useEffect(() => {
    const u = getStoredUser();
    if (!u || u.role === 'client') { router.replace('/login'); return; }
    setUser(u);
  }, []);
```

Replace with:

```typescript
  useEffect(() => {
    const u = getStoredUser();
    if (!u || u.role === 'client') { router.replace('/login'); return; }
    // Gate: firm users with inactive subscription must complete payment
    apiFetch('/api/auth/me').then(me => {
      storeUser(me.data.user);
      const firm = me.data.firm;
      if (firm && firm.subscription_status !== 'active') {
        router.replace('/pay');
        return;
      }
      setUser(me.data.user);
    }).catch(() => {
      router.replace('/login');
    });
  }, []);
```

Also add `apiFetch` to the imports at the top of the file — it's already imported in other dashboard files; add it here:

```typescript
import { getStoredUser, clearToken, apiFetch, storeUser } from '@/lib/auth-client';
```

- [ ] **Step 3: Commit**

```bash
git add app/dashboard/layout.tsx
git commit -m "feat: gate dashboard on subscription_status, add Billing nav link"
```

---

## Task 14: Create /dashboard/billing page

**Files:**
- Create: `app/dashboard/billing/page.tsx`

- [ ] **Step 1: Create billing page**

```typescript
// app/dashboard/billing/page.tsx
'use client';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/auth-client';

const PLAN_LABELS: Record<string, string> = {
  starter: 'Starter — $149/month',
  growth:  'Growth — $299/month',
  pro:     'Pro — $499/month',
};

function formatDate(ts: number) {
  return new Date(ts * 1000).toLocaleDateString('en-US', {
    year: 'numeric', month: 'long', day: 'numeric',
  });
}

export default function BillingPage() {
  const [info, setInfo] = useState<{
    plan: string | null;
    status: string;
    nextBillingDate: number | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    apiFetch('/api/stripe/subscription-info')
      .then(d => setInfo(d.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleManage() {
    setOpening(true);
    try {
      const data = await apiFetch('/api/stripe/portal', { method: 'POST' });
      window.location.href = data.url;
    } catch (err: any) {
      alert(err.message || 'Could not open billing portal');
      setOpening(false);
    }
  }

  const labelStyle: React.CSSProperties = {
    fontSize: 10, fontWeight: 500, letterSpacing: '0.1em',
    textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 4,
  };
  const valueStyle: React.CSSProperties = {
    fontSize: 15, fontWeight: 500, color: 'var(--text)',
  };

  return (
    <>
      {/* Topbar */}
      <div style={{
        background: 'white', borderBottom: '1px solid var(--border)',
        padding: '0 28px', height: 52,
        display: 'flex', alignItems: 'center',
        position: 'sticky', top: 0, zIndex: 5,
      }}>
        <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--text)', letterSpacing: '-0.01em' }}>
          Billing
        </span>
      </div>

      <div style={{ padding: '32px 28px', maxWidth: 560 }}>
        {loading ? (
          <div style={{ color: 'var(--text-3)', fontSize: 13 }}>Loading…</div>
        ) : !info ? (
          <div style={{ color: 'var(--text-3)', fontSize: 13 }}>Could not load billing info.</div>
        ) : (
          <div style={{
            background: 'white', border: '1px solid var(--border)',
            borderRadius: 12, padding: '28px 28px', display: 'flex',
            flexDirection: 'column', gap: 24,
          }}>
            <div>
              <div style={labelStyle}>Current Plan</div>
              <div style={valueStyle}>
                {info.plan ? PLAN_LABELS[info.plan] || info.plan : 'Unknown'}
              </div>
            </div>

            <div>
              <div style={labelStyle}>Status</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{
                  display: 'inline-block', width: 7, height: 7, borderRadius: '50%',
                  background: info.status === 'active' ? 'var(--green, #22c55e)' : '#f59e0b',
                }} />
                <span style={{ ...valueStyle, textTransform: 'capitalize' }}>{info.status}</span>
              </div>
            </div>

            {info.nextBillingDate && (
              <div>
                <div style={labelStyle}>Next Billing Date</div>
                <div style={valueStyle}>{formatDate(info.nextBillingDate)}</div>
              </div>
            )}

            <div style={{ paddingTop: 8, borderTop: '1px solid var(--border)' }}>
              <button
                onClick={handleManage}
                disabled={opening}
                className="btn-primary"
                style={{ padding: '9px 20px', fontSize: 11, letterSpacing: '0.08em', opacity: opening ? 0.6 : 1 }}
              >
                {opening ? 'Opening…' : 'Manage Subscription'}
              </button>
              <p style={{ fontSize: 11, color: 'var(--text-4)', marginTop: 10 }}>
                Update payment method, download invoices, or cancel your plan via the Stripe portal.
              </p>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add app/dashboard/billing/page.tsx
git commit -m "feat: add /dashboard/billing page"
```

---

## Task 15: API route — subscription info for billing page

**Files:**
- Create: `app/api/stripe/subscription-info/route.ts`

- [ ] **Step 1: Create route**

```typescript
// app/api/stripe/subscription-info/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import stripe from '@/lib/stripe';

export async function GET(req: NextRequest) {
  const result = await requireFirmUser(req);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { data: firm } = await supabaseAdmin
    .from('firms')
    .select('stripe_subscription_id, subscription_status, subscription_plan')
    .eq('id', ctx.firmId)
    .single();

  if (!firm) return NextResponse.json({ error: 'Firm not found' }, { status: 404 });

  let nextBillingDate: number | null = null;

  if (firm.stripe_subscription_id) {
    try {
      const sub = await stripe.subscriptions.retrieve(firm.stripe_subscription_id);
      nextBillingDate = sub.current_period_end;
    } catch {
      // Stripe lookup failed — return DB data only
    }
  }

  return NextResponse.json({
    data: {
      plan: firm.subscription_plan,
      status: firm.subscription_status,
      nextBillingDate,
    },
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/stripe/subscription-info/route.ts
git commit -m "feat: add GET /api/stripe/subscription-info route"
```

---

## Task 16: Push to develop branch

- [ ] **Step 1: Verify everything builds**

```bash
npm run type-check
```

Expected: no TypeScript errors.

- [ ] **Step 2: Check for any Stripe import issues**

```bash
npm run build 2>&1 | tail -30
```

Expected: build succeeds. If there are errors about Stripe types, run `npm install --save-dev @types/stripe` or ensure the stripe package version is correct.

- [ ] **Step 3: Push to develop**

```bash
git push origin claude/interesting-newton-01be7b:develop
```

Expected: branch pushed successfully.

---

## Notes for Reviewer

1. **Stripe webhook endpoint** — after deploying to Vercel, register `https://yourdomain.com/api/stripe/webhook` in the Stripe Dashboard → Webhooks. Listen for: `invoice.paid`, `invoice.payment_failed`, `customer.subscription.deleted`, `customer.subscription.updated`. Copy the signing secret into `STRIPE_WEBHOOK_SECRET`.

2. **Price IDs** — create products in the Stripe Dashboard (Starter $149/mo, Growth $299/mo, Pro $499/mo), copy each price ID into the Vercel env vars `STRIPE_PRICE_STARTER`, `STRIPE_PRICE_GROWTH`, `STRIPE_PRICE_PRO`.

3. **Customer Portal** — enable the Stripe Customer Portal in the Stripe Dashboard (Settings → Billing → Customer portal) and configure allowed actions (cancel subscription, update payment method).

4. **Existing firms** — any firms created before this migration will have `subscription_status: 'inactive'`. If you need to grandfather them in, run:
   ```sql
   UPDATE firms SET subscription_status = 'active' WHERE id = '<firm-id>';
   ```
