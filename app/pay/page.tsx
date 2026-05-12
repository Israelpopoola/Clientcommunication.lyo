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
