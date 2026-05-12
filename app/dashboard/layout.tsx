'use client';
import { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { getStoredUser, clearToken, apiFetch, storeUser } from '@/lib/auth-client';
import { getTheme, setTheme } from '@/lib/theme';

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

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<any>(null);
  const [counts, setCounts] = useState({ pending: 0 });
  const [dark, setDark] = useState(false);

  useEffect(() => { setDark(getTheme() === 'dark'); }, []);

  function handleThemeToggle() {
    const next = !dark;
    setDark(next);
    setTheme(next ? 'dark' : 'light');
  }

  useEffect(() => {
    const u = getStoredUser();
    if (!u || u.role === 'client') { router.replace('/login'); return; }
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

  function handleSignOut() {
    clearToken();
    router.replace('/login');
  }

  if (!user) return null;

  return (
    <div style={{ display: 'flex', minHeight: '100vh', fontFamily: "'Inter', sans-serif", background: 'var(--bg)' }}>

      {/* Sidebar */}
      <aside style={{
        width: 'var(--sidebar-w)', minWidth: 'var(--sidebar-w)',
        background: 'var(--bg)',
        borderRight: '1px solid var(--border)',
        display: 'flex', flexDirection: 'column',
        position: 'fixed', top: 0, left: 0, bottom: 0, overflowY: 'auto',
        zIndex: 10,
      }}>
        {/* Wordmark */}
        <div style={{ padding: '24px 20px 20px', borderBottom: '1px solid var(--border)' }}>
          <div style={{
            fontFamily: "'Newsreader', serif",
            fontStyle: 'italic',
            fontSize: 20,
            color: 'var(--text)',
            letterSpacing: '-0.01em',
            lineHeight: 1.2,
          }}>
            Ly&#333; CC
          </div>
          <div style={{ fontSize: 10, color: 'var(--text-3)', letterSpacing: '0.06em', marginTop: 4, textTransform: 'uppercase' }}>
            {user.firm?.name || 'Dashboard'}
          </div>
        </div>

        {/* Nav */}
        <nav style={{ padding: '12px 12px', flex: 1 }}>
          {NAV.map(item => {
            const active = pathname === item.href || (item.href !== '/dashboard' && pathname?.startsWith(item.href));
            return (
              <Link key={item.href} href={item.href}
                style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '9px 12px',
                  fontSize: 13,
                  color: active ? 'var(--text)' : 'var(--text-2)',
                  fontWeight: active ? 500 : 400,
                  background: 'transparent',
                  borderLeft: active ? '2px solid var(--text)' : '2px solid transparent',
                  textDecoration: 'none', marginBottom: 2,
                  transition: 'color 0.15s, border-color 0.15s',
                  letterSpacing: '0.01em',
                }}
              >
                <span style={{ fontSize: 12, width: 16, textAlign: 'center', flexShrink: 0, opacity: active ? 1 : 0.6 }}>{item.icon}</span>
                <span style={{ flex: 1 }}>{item.label}</span>
                {item.countKey === 'pending' && counts.pending > 0 && (
                  <span style={{
                    fontSize: 10, fontWeight: 600, padding: '1px 6px',
                    background: 'var(--bg-active)', color: 'var(--text-2)',
                    borderRadius: 10,
                  }}>{counts.pending}</span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Footer */}
        <div style={{ padding: '12px 12px', borderTop: '1px solid var(--border)' }}>
          {/* User row */}
          <div style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '8px 12px', marginBottom: 4,
          }}>
            <div style={{
              width: 28, height: 28, background: 'var(--bg-active)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: 11, fontWeight: 600, color: 'var(--text-2)', flexShrink: 0,
            }}>
              {(user.full_name || user.email || '?')[0].toUpperCase()}
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 500, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user.full_name || user.email}
              </div>
              <div style={{ fontSize: 10, color: 'var(--text-3)', textTransform: 'capitalize' }}>{user.role}</div>
            </div>
          </div>

          {/* Theme toggle + sign out row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 12px' }}>
            {/* Toggle: icon + track */}
            <button
              onClick={handleThemeToggle}
              title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
              style={{
                display: 'flex', alignItems: 'center', gap: 8,
                background: 'none', border: 'none', cursor: 'pointer', padding: '5px 0',
              }}
            >
              {/* Icon — sun or moon, crossfades */}
              <div style={{ position: 'relative', width: 14, height: 14, flexShrink: 0 }}>
                {/* Sun */}
                <svg
                  width="14" height="14" viewBox="0 0 24 24" fill="none"
                  style={{ position: 'absolute', inset: 0, opacity: dark ? 0 : 1, transition: 'opacity 0.3s' }}
                >
                  <circle cx="12" cy="12" r="4.5" stroke="#9e9d9a" strokeWidth="1.5"/>
                  <line x1="12" y1="2" x2="12" y2="5" stroke="#9e9d9a" strokeWidth="1.5" strokeLinecap="round"/>
                  <line x1="12" y1="19" x2="12" y2="22" stroke="#9e9d9a" strokeWidth="1.5" strokeLinecap="round"/>
                  <line x1="4.22" y1="4.22" x2="6.34" y2="6.34" stroke="#9e9d9a" strokeWidth="1.5" strokeLinecap="round"/>
                  <line x1="17.66" y1="17.66" x2="19.78" y2="19.78" stroke="#9e9d9a" strokeWidth="1.5" strokeLinecap="round"/>
                  <line x1="2" y1="12" x2="5" y2="12" stroke="#9e9d9a" strokeWidth="1.5" strokeLinecap="round"/>
                  <line x1="19" y1="12" x2="22" y2="12" stroke="#9e9d9a" strokeWidth="1.5" strokeLinecap="round"/>
                  <line x1="4.22" y1="19.78" x2="6.34" y2="17.66" stroke="#9e9d9a" strokeWidth="1.5" strokeLinecap="round"/>
                  <line x1="17.66" y1="6.34" x2="19.78" y2="4.22" stroke="#9e9d9a" strokeWidth="1.5" strokeLinecap="round"/>
                </svg>
                {/* Moon */}
                <svg
                  width="14" height="14" viewBox="0 0 24 24" fill="none"
                  style={{ position: 'absolute', inset: 0, opacity: dark ? 1 : 0, transition: 'opacity 0.3s' }}
                >
                  <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" stroke="#9e9d9a" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </div>

              {/* Track */}
              <div style={{
                width: 30, height: 16, borderRadius: 8,
                background: dark ? '#3a3a3a' : '#d1d1ce',
                position: 'relative', flexShrink: 0,
                transition: 'background 0.3s',
              }}>
                {/* Thumb */}
                <div style={{
                  position: 'absolute',
                  top: 2,
                  left: dark ? 14 : 2,
                  width: 12, height: 12, borderRadius: '50%',
                  background: '#ffffff',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.25)',
                  transition: 'left 0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                }} />
              </div>
            </button>

            <button
              onClick={handleSignOut}
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                fontSize: 11, color: 'var(--text-3)', letterSpacing: '0.04em',
                padding: '5px 0', transition: 'color 0.15s',
              }}
              onMouseEnter={e => (e.currentTarget.style.color = 'var(--text)')}
              onMouseLeave={e => (e.currentTarget.style.color = 'var(--text-3)')}
            >
              Sign out
            </button>
          </div>
        </div>
      </aside>

      {/* Main */}
      <main style={{ marginLeft: 'var(--sidebar-w)', flex: 1, minWidth: 0, background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
        {children}
      </main>
    </div>
  );
}
