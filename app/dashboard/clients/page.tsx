'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/auth-client';

function relTime(iso: string) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

export default function ClientsPage() {
  const router = useRouter();
  const [clients, setClients] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [drawerError, setDrawerError] = useState('');

  // Toast state
  const [toast, setToast] = useState('');

  useEffect(() => {
    apiFetch('/api/clients')
      .then(r => setClients(r.data || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function openDrawer() {
    setFirstName('');
    setLastName('');
    setEmail('');
    setDrawerError('');
    setDrawerOpen(true);
  }

  function closeDrawer() {
    setDrawerOpen(false);
    setDrawerError('');
  }

  function showToast(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(''), 3000);
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setDrawerError('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/clients', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName, lastName, email }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setDrawerError(data.error || 'Something went wrong');
        return;
      }
      setClients(prev => [data.data, ...prev]);
      closeDrawer();
      showToast(`Invite sent to ${email}`);
    } catch {
      setDrawerError('Network error — please try again');
    } finally {
      setSubmitting(false);
    }
  }

  const filtered = clients.filter(c => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      c.full_name?.toLowerCase().includes(q) ||
      c.email?.toLowerCase().includes(q)
    );
  });

  const inputStyle: React.CSSProperties = {
    display: 'block', width: '100%', padding: '11px 0',
    fontSize: 13, color: 'var(--text)', background: 'transparent',
    border: 'none', borderBottom: '1px solid var(--border-2)',
    outline: 'none', fontFamily: 'inherit', boxSizing: 'border-box',
  };
  const labelStyle: React.CSSProperties = {
    display: 'block', fontSize: 10, fontWeight: 500,
    letterSpacing: '0.1em', textTransform: 'uppercase',
    color: 'var(--text-3)', marginBottom: 6,
  };

  return (
    <>
      {/* Toast */}
      {toast && (
        <div style={{
          position: 'fixed', top: 20, right: 20, zIndex: 200,
          background: '#111', color: '#fff',
          padding: '11px 18px', borderRadius: 8,
          fontSize: 13, boxShadow: '0 4px 16px rgba(0,0,0,0.18)',
          pointerEvents: 'none',
        }}>
          {toast}
        </div>
      )}

      {/* Drawer overlay */}
      {drawerOpen && (
        <div
          onClick={closeDrawer}
          style={{
            position: 'fixed', inset: 0, zIndex: 49,
            background: 'rgba(0,0,0,0.2)',
          }}
        />
      )}

      {/* Drawer panel */}
      <div style={{
        position: 'fixed', top: 0, right: 0, height: '100vh', width: 360,
        background: 'white', borderLeft: '1px solid var(--border)',
        zIndex: 50, padding: '32px 28px',
        transform: drawerOpen ? 'translateX(0)' : 'translateX(100%)',
        transition: 'transform 0.22s ease',
        display: 'flex', flexDirection: 'column',
        boxSizing: 'border-box',
      }}>
        <div style={{ marginBottom: 28 }}>
          <p style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 6 }}>
            New Client
          </p>
          <h2 style={{ fontSize: 20, fontWeight: 600, color: 'var(--text)', letterSpacing: '-0.01em' }}>
            Add client
          </h2>
        </div>

        <form onSubmit={handleInvite} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', gap: 14, marginBottom: 24 }}>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>First Name</label>
              <input
                style={inputStyle}
                type="text"
                value={firstName}
                onChange={e => setFirstName(e.target.value)}
                placeholder="Jane"
                required
                autoFocus
              />
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Last Name</label>
              <input
                style={inputStyle}
                type="text"
                value={lastName}
                onChange={e => setLastName(e.target.value)}
                placeholder="Smith"
                required
              />
            </div>
          </div>

          <div style={{ marginBottom: 32 }}>
            <label style={labelStyle}>Email Address</label>
            <input
              style={inputStyle}
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="jane@example.com"
              required
            />
          </div>

          {drawerError && (
            <div style={{
              marginBottom: 20, padding: '10px 14px',
              background: 'rgba(159,64,61,0.06)',
              border: '1px solid rgba(159,64,61,0.2)',
              borderRadius: 6, fontSize: 12, color: '#9f403d',
            }}>
              {drawerError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-primary"
            style={{ width: '100%', padding: '11px', fontSize: 11, letterSpacing: '0.1em', opacity: submitting ? 0.6 : 1 }}
          >
            {submitting ? 'Sending…' : 'Send Invite'}
          </button>

          <button
            type="button"
            onClick={closeDrawer}
            className="btn-ghost"
            style={{ width: '100%', marginTop: 10, fontSize: 11 }}
          >
            Cancel
          </button>
        </form>
      </div>

      {/* Topbar */}
      <div style={{
        background: 'white', borderBottom: '1px solid var(--border)',
        padding: '0 28px', height: 52,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        position: 'sticky', top: 0, zIndex: 5,
      }}>
        <span style={{ fontSize: 15, fontWeight: 500, color: 'var(--text)', letterSpacing: '-0.01em' }}>Clients</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ fontSize: 12, color: 'var(--text-3)' }}>{filtered.length} client{filtered.length !== 1 ? 's' : ''}</span>
          <button
            onClick={openDrawer}
            className="btn-primary"
            style={{ padding: '6px 14px', fontSize: 11, letterSpacing: '0.08em' }}
          >
            + Add Client
          </button>
        </div>
      </div>

      <div style={{ padding: '20px 28px' }}>

        {/* Search */}
        <div style={{ maxWidth: 300, marginBottom: 18 }}>
          <div style={{ position: 'relative' }}>
            <span style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-4)', fontSize: 13, pointerEvents: 'none' }}>⌕</span>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search clients…"
              style={{ paddingLeft: 32, height: 34, fontSize: 13, borderRadius: 8 }}
            />
          </div>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-3)', fontSize: 13 }}>Loading…</div>
        ) : filtered.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '80px 0' }}>
            <div style={{ fontSize: 14, color: 'var(--text-2)', marginBottom: 6 }}>
              {clients.length === 0 ? 'No clients yet' : 'No clients match your search'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-3)' }}>
              {clients.length === 0
                ? <span>Click <strong>+ Add Client</strong> to invite your first client</span>
                : 'Try a different search'}
            </div>
          </div>
        ) : (
          <div style={{ background: 'white', border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--bg)', borderBottom: '1px solid var(--border)' }}>
                  {['Client', 'Email', 'Phone', 'Conversations', 'Last Active'].map(h => (
                    <th key={h} style={{
                      padding: '9px 16px', textAlign: 'left',
                      fontSize: 11, fontWeight: 500, color: 'var(--text-3)',
                      letterSpacing: '0.04em', textTransform: 'uppercase',
                    }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((client, i) => (
                  <tr
                    key={client.id}
                    onClick={() => router.push(`/dashboard/conversations?client=${client.id}`)}
                    style={{
                      borderBottom: i < filtered.length - 1 ? '1px solid var(--border)' : 'none',
                      cursor: 'pointer', transition: 'background 0.1s',
                    }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg)')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'white')}
                  >
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{
                          width: 32, height: 32, borderRadius: '50%', background: 'var(--bg-active)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 13, fontWeight: 600, color: 'var(--text-2)', flexShrink: 0,
                        }}>
                          {(client.full_name || client.email || '?')[0].toUpperCase()}
                        </div>
                        <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--text)' }}>
                          {client.full_name || 'Unnamed'}
                        </span>
                      </div>
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: 13, color: 'var(--text-2)' }}>
                      {client.email || '—'}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: 13, color: 'var(--text-2)' }}>
                      {client.phone_number
                        ? <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                            {client.phone_number}
                            {client.phone_verified && <span style={{ fontSize: 10, color: 'var(--green)' }}>✓ WA</span>}
                          </span>
                        : <span style={{ color: 'var(--text-4)' }}>—</span>}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: 13, color: 'var(--text-2)' }}>
                      {client.conversation_count ?? '—'}
                    </td>
                    <td style={{ padding: '12px 16px', fontSize: 12, color: 'var(--text-3)' }}>
                      {client.updated_at ? relTime(client.updated_at) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
