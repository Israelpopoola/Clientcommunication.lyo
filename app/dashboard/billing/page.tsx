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
                  background: info.status === 'active' ? '#22c55e' : '#f59e0b',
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
