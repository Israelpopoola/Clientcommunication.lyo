'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { signIn, storeUser, apiFetch } from '@/lib/auth-client';

const S = {
  page: {
    minHeight: '100vh',
    background: 'var(--bg)',
    display: 'flex',
    flexDirection: 'column' as const,
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: "'Inter', sans-serif",
    padding: '40px 24px',
  },
  wordmark: {
    fontFamily: "'Newsreader', serif",
    fontStyle: 'italic' as const,
    fontSize: 22,
    color: 'var(--text)',
    letterSpacing: '-0.01em',
    marginBottom: 64,
  },
  card: {
    width: '100%',
    maxWidth: 380,
  },
  headline: {
    fontFamily: "'Newsreader', serif",
    fontStyle: 'italic' as const,
    fontSize: 40,
    fontWeight: 400,
    color: 'var(--text)',
    lineHeight: 1.1,
    marginBottom: 8,
  },
  sub: {
    fontSize: 13,
    color: 'var(--text-2)',
    letterSpacing: '0.02em',
    marginBottom: 48,
  },
  label: {
    display: 'block' as const,
    fontSize: 10,
    fontWeight: 500,
    letterSpacing: '0.12em',
    textTransform: 'uppercase' as const,
    color: 'var(--text-2)',
    marginBottom: 8,
  },
  input: {
    display: 'block' as const,
    width: '100%',
    padding: '12px 0',
    fontSize: 14,
    color: 'var(--text)',
    background: 'transparent',
    border: 'none',
    borderBottom: '1px solid var(--border-2)',
    outline: 'none',
    fontFamily: "'Inter', sans-serif",
    transition: 'border-color 0.2s',
  },
  fieldWrap: { marginBottom: 28 },
  error: {
    marginBottom: 20,
    padding: '10px 14px',
    background: 'rgba(159,64,61,0.06)',
    border: '1px solid rgba(159,64,61,0.2)',
    fontSize: 12,
    color: '#9f403d',
    letterSpacing: '0.02em',
  },
  btn: {
    width: '100%',
    padding: '14px',
    background: 'var(--text)',
    color: 'var(--bg)',
    border: 'none',
    fontSize: 11,
    fontFamily: "'Inter', sans-serif",
    fontWeight: 500,
    letterSpacing: '0.12em',
    textTransform: 'uppercase' as const,
    cursor: 'pointer',
    transition: 'opacity 0.2s',
    marginTop: 8,
  },
  hint: {
    marginTop: 32,
    fontSize: 12,
    color: 'var(--text-2)',
    textAlign: 'center' as const,
    lineHeight: 1.8,
  },
  footer: {
    marginTop: 48,
    paddingTop: 24,
    borderTop: '1px solid var(--border)',
    fontSize: 10,
    color: 'var(--text-4)',
    textAlign: 'center' as const,
    letterSpacing: '0.08em',
    textTransform: 'uppercase' as const,
  },
};

export default function PortalLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      await signIn(email, password);
      const me = await apiFetch('/api/auth/me');
      const user = me.data.user;
      if (user.role !== 'client') {
        setError('This portal is for clients only.');
        setLoading(false);
        return;
      }
      storeUser(user);
      router.replace('/portal/chat');
    } catch (err: any) {
      setError(err.message || 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={S.page}>
      <div style={S.wordmark}>Ly&#333; CC</div>

      <div style={S.card}>
        <h1 style={S.headline}>Access your portal.</h1>
        <p style={S.sub}>Sign in to your client account</p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={S.fieldWrap}>
            <label style={S.label}>Email Address</label>
            <input
              style={S.input}
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
              required
              autoComplete="email"
            />
          </div>

          <div style={{ ...S.fieldWrap, marginBottom: 36 }}>
            <label style={S.label}>Password</label>
            <input
              style={S.input}
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="••••••••"
              required
              autoComplete="current-password"
            />
          </div>

          {error && <div style={S.error}>{error}</div>}

          <button
            type="submit"
            style={{ ...S.btn, opacity: loading ? 0.5 : 1 }}
            disabled={loading}
          >
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>

        <p style={S.hint}>
          Need access?{' '}
          <span style={{ color: 'var(--text)', textDecoration: 'underline' }}>Contact your advisory firm</span>
          {' '}to request an invitation.
        </p>

        <div style={S.footer}>
          Powered by Ly&#333; CC · Secure · Encrypted
        </div>
      </div>
    </div>
  );
}
