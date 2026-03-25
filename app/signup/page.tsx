'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { storeUser, apiFetch } from '@/lib/auth-client';

const INDUSTRIES = [
  'Accounting & Tax', 'Legal', 'Financial Planning', 'Insurance',
  'Real Estate', 'Consulting', 'Healthcare', 'Other',
];

function toSlug(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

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
  card: { width: '100%', maxWidth: 420 },
  stepLabel: {
    fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase' as const,
    color: 'var(--text-4)', marginBottom: 8,
  },
  headline: {
    fontFamily: "'Newsreader', serif", fontStyle: 'italic' as const,
    fontSize: 34, fontWeight: 400, color: 'var(--text)',
    lineHeight: 1.15, marginBottom: 36,
  },
  label: {
    display: 'block' as const, fontSize: 10, fontWeight: 500,
    letterSpacing: '0.12em', textTransform: 'uppercase' as const,
    color: 'var(--text-2)', marginBottom: 8,
  },
  input: {
    display: 'block' as const, width: '100%', padding: '12px 0',
    fontSize: 14, color: 'var(--text)', background: 'transparent',
    border: 'none', borderBottom: '1px solid var(--border-2)',
    outline: 'none', fontFamily: "'Inter', sans-serif", transition: 'border-color 0.2s',
    boxSizing: 'border-box' as const,
  },
  select: {
    display: 'block' as const, width: '100%', padding: '12px 0',
    fontSize: 14, color: 'var(--text)', background: 'transparent',
    border: 'none', borderBottom: '1px solid var(--border-2)',
    outline: 'none', fontFamily: "'Inter', sans-serif", appearance: 'none' as const,
    cursor: 'pointer',
  },
  textarea: {
    display: 'block' as const, width: '100%', padding: '12px 0',
    fontSize: 14, color: 'var(--text)', background: 'transparent',
    border: 'none', borderBottom: '1px solid var(--border-2)',
    outline: 'none', fontFamily: "'Inter', sans-serif", resize: 'vertical' as const,
    minHeight: 80, boxSizing: 'border-box' as const,
  },
  fieldWrap: { marginBottom: 28 },
  hint: { fontSize: 11, color: 'var(--text-4)', marginTop: 6 },
  error: {
    marginBottom: 20, padding: '10px 14px',
    background: 'rgba(159,64,61,0.06)', border: '1px solid rgba(159,64,61,0.2)',
    fontSize: 12, color: '#9f403d', letterSpacing: '0.02em',
  },
  btn: {
    width: '100%', padding: '14px',
    background: 'var(--text)', color: 'var(--bg)',
    border: 'none', fontSize: 11, fontFamily: "'Inter', sans-serif",
    fontWeight: 500, letterSpacing: '0.12em', textTransform: 'uppercase' as const,
    cursor: 'pointer', transition: 'opacity 0.2s', marginTop: 8,
  },
  btnBack: {
    background: 'none', border: 'none', cursor: 'pointer',
    fontSize: 11, color: 'var(--text-3)', padding: '10px 0',
    letterSpacing: '0.08em', textTransform: 'uppercase' as const,
    fontFamily: "'Inter', sans-serif", width: '100%', marginTop: 8,
  },
  toggleRow: {
    display: 'flex', alignItems: 'center',
    justifyContent: 'space-between', paddingBottom: 12,
    borderBottom: '1px solid var(--border)',
  },
};

export default function SignupPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    firmName: '', slug: '', industry: '',
    firstName: '', lastName: '', email: '', password: '',
    confidenceThreshold: 75, approvalMode: false, greetingMessage: '',
  });

  function set(key: string, value: any) {
    setForm(f => ({ ...f, [key]: value }));
  }

  function handleFirmNameChange(value: string) {
    setForm(f => ({ ...f, firmName: value, slug: toSlug(value) }));
  }

  function validateStep1(): string | null {
    if (!form.firmName.trim()) return 'Firm name is required';
    if (!form.slug.trim()) return 'Firm identifier is required';
    if (!/^[a-z0-9-]{2,40}$/.test(form.slug)) return 'Identifier: 2–40 lowercase letters, numbers, or hyphens';
    return null;
  }

  function validateStep2(): string | null {
    if (!form.firstName.trim()) return 'First name is required';
    if (!form.lastName.trim()) return 'Last name is required';
    if (!form.email.trim()) return 'Email is required';
    if (form.password.length < 8) return 'Password must be at least 8 characters';
    return null;
  }

  function nextStep() {
    setError('');
    const e = step === 1 ? validateStep1() : validateStep2();
    if (e) { setError(e); return; }
    setStep(s => s + 1);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firmName: form.firmName,
          slug: form.slug,
          industry: form.industry,
          firstName: form.firstName,
          lastName: form.lastName,
          email: form.email,
          password: form.password,
          confidenceThreshold: String(form.confidenceThreshold / 100),
          approvalMode: String(form.approvalMode),
          greetingMessage: form.greetingMessage,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Signup failed');

      if (data.autoLoginFailed) {
        router.replace('/login?welcome=1');
        return;
      }

      const me = await apiFetch('/api/auth/me');
      storeUser(me.data.user);
      router.replace('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  const stepTitles = ['Your firm.', 'Your account.', 'Configure Leo.'];

  return (
    <div style={S.page}>
      <div style={S.wordmark}>Ly&#333; CC</div>

      <div style={S.card}>
        <p style={S.stepLabel}>Step {step} of 3</p>
        <h1 style={S.headline}>{stepTitles[step - 1]}</h1>

        {error && <div style={S.error}>{error}</div>}

        <form onSubmit={step === 3 ? handleSubmit : (e) => { e.preventDefault(); nextStep(); }}>

          {/* Step 1 — Firm details */}
          {step === 1 && (
            <>
              <div style={S.fieldWrap}>
                <label style={S.label}>Firm Name</label>
                <input style={S.input} type="text" value={form.firmName}
                  onChange={e => handleFirmNameChange(e.target.value)}
                  placeholder="Acme Advisory LLC" required autoFocus />
              </div>

              <div style={S.fieldWrap}>
                <label style={S.label}>Firm Identifier</label>
                <input style={S.input} type="text" value={form.slug}
                  onChange={e => set('slug', toSlug(e.target.value))}
                  placeholder="acme-advisory" required />
                <p style={S.hint}>Unique URL-friendly ID · lowercase letters, numbers, hyphens</p>
              </div>

              <div style={{ ...S.fieldWrap, marginBottom: 36 }}>
                <label style={S.label}>Industry</label>
                <select style={S.select} value={form.industry}
                  onChange={e => set('industry', e.target.value)}>
                  <option value="">Select industry</option>
                  {INDUSTRIES.map(i => <option key={i} value={i}>{i}</option>)}
                </select>
              </div>

              <button type="submit" style={S.btn}>Continue</button>
              <div style={{ marginTop: 24, fontSize: 12, color: 'var(--text-2)', textAlign: 'center' as const }}>
                Already have an account?{' '}
                <a href="/login" style={{ color: 'var(--text)', textDecoration: 'underline' }}>Sign in</a>
              </div>
            </>
          )}

          {/* Step 2 — Account details */}
          {step === 2 && (
            <>
              <div style={{ display: 'flex', gap: 16, marginBottom: 28 }}>
                <div style={{ flex: 1 }}>
                  <label style={S.label}>First Name</label>
                  <input style={S.input} type="text" value={form.firstName}
                    onChange={e => set('firstName', e.target.value)}
                    placeholder="Jane" required autoFocus />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={S.label}>Last Name</label>
                  <input style={S.input} type="text" value={form.lastName}
                    onChange={e => set('lastName', e.target.value)}
                    placeholder="Smith" required />
                </div>
              </div>

              <div style={S.fieldWrap}>
                <label style={S.label}>Email</label>
                <input style={S.input} type="email" value={form.email}
                  onChange={e => set('email', e.target.value)}
                  placeholder="jane@acmeadvisory.com" required />
              </div>

              <div style={{ ...S.fieldWrap, marginBottom: 36 }}>
                <label style={S.label}>Password</label>
                <input style={S.input} type="password" value={form.password}
                  onChange={e => set('password', e.target.value)}
                  placeholder="Min. 8 characters" required />
              </div>

              <button type="submit" style={S.btn}>Continue</button>
              <button type="button" style={S.btnBack}
                onClick={() => { setError(''); setStep(1); }}>
                ← Back
              </button>
            </>
          )}

          {/* Step 3 — Leo configuration */}
          {step === 3 && (
            <>
              <div style={S.fieldWrap}>
                <label style={S.label}>
                  Confidence Threshold — {form.confidenceThreshold}%
                </label>
                <input
                  type="range" min={50} max={100} step={5}
                  value={form.confidenceThreshold}
                  onChange={e => set('confidenceThreshold', Number(e.target.value))}
                  style={{ width: '100%', marginTop: 8, cursor: 'pointer' }}
                />
                <p style={S.hint}>
                  Leo sends replies automatically above this confidence. Below it, replies wait for your review.
                </p>
              </div>

              <div style={{ ...S.fieldWrap, marginBottom: 28 }}>
                <div style={S.toggleRow}>
                  <div>
                    <p style={{ fontSize: 14, color: 'var(--text)', margin: 0 }}>Approval Mode</p>
                    <p style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 2, marginBottom: 0 }}>
                      Hold all Leo replies for your review before sending
                    </p>
                  </div>
                  <input type="checkbox" checked={form.approvalMode}
                    onChange={e => set('approvalMode', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', flexShrink: 0 }} />
                </div>
              </div>

              <div style={{ ...S.fieldWrap, marginBottom: 36 }}>
                <label style={S.label}>
                  Leo Greeting{' '}
                  <span style={{ color: 'var(--text-4)', fontWeight: 400, textTransform: 'none' as const }}>
                    (optional)
                  </span>
                </label>
                <textarea style={S.textarea}
                  value={form.greetingMessage}
                  onChange={e => set('greetingMessage', e.target.value)}
                  placeholder="Hi! I'm Leo, your AI advisor. How can I help you today?" />
                <p style={S.hint}>Shown to clients when they first open the chat portal.</p>
              </div>

              <button
                type="submit"
                style={{ ...S.btn, opacity: loading ? 0.5 : 1 }}
                disabled={loading}
              >
                {loading ? 'Creating your account…' : 'Create Account'}
              </button>
              <button type="button" style={S.btnBack}
                onClick={() => { setError(''); setStep(2); }}>
                ← Back
              </button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
