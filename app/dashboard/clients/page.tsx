'use client';
import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/auth-client';

function relTime(iso: string) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}

function LeoToggle({ enabled, onChange }: { enabled: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={e => { e.stopPropagation(); onChange(!enabled); }}
      style={{
        width: 36, height: 20, borderRadius: 10, border: 'none',
        cursor: 'pointer', padding: 0, position: 'relative',
        background: enabled ? '#16a34a' : '#d1d5db',
        transition: 'background 0.15s',
        flexShrink: 0,
      }}
      aria-label={enabled ? 'Leo on' : 'Leo off'}
    >
      <span style={{
        position: 'absolute', top: 3, left: enabled ? 18 : 3,
        width: 14, height: 14, borderRadius: '50%', background: 'white',
        transition: 'left 0.15s',
        boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
      }} />
    </button>
  );
}

function InviteLinkModal({ email, link, onClose }: { email: string; link: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { /* clipboard blocked — the link is selectable below */ }
  }
  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        role="dialog" aria-labelledby="invite-link-title"
        style={{ background: 'white', borderRadius: 12, padding: '28px 28px 22px', width: 440, maxWidth: 'calc(100vw - 32px)', boxShadow: '0 8px 32px rgba(0,0,0,0.18)' }}
      >
        <p id="invite-link-title" style={{ fontSize: 15, fontWeight: 600, color: 'var(--text)', marginBottom: 8 }}>Client created</p>
        <p style={{ fontSize: 13, color: 'var(--text-secondary, #555)', marginBottom: 16, lineHeight: 1.5 }}>
          Email isn&apos;t set up on this install, so no invite was sent. Give this one-time link to {email}. It lets them set a password and open their portal.
        </p>
        <input
          readOnly value={link} onFocus={e => e.currentTarget.select()}
          style={{ width: '100%', fontSize: 12, padding: '9px 10px', border: '1px solid var(--border)', borderRadius: 6, marginBottom: 18, fontFamily: 'monospace' }}
        />
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button onClick={onClose} className="btn-ghost" style={{ fontSize: 12, padding: '8px 16px' }}>Done</button>
          <button onClick={copy} className="btn-primary" style={{ fontSize: 12, padding: '8px 16px' }}>{copied ? 'Copied' : 'Copy link'}</button>
        </div>
      </div>
    </div>
  );
}

function ConfirmModal({
  message, onConfirm, onCancel,
}: { message: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      onClick={onCancel}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: 'white', borderRadius: 12, padding: '28px 28px 22px',
          width: 360, boxShadow: '0 8px 32px rgba(0,0,0,0.18)',
        }}
      >
        <p style={{ fontSize: 14, color: 'var(--text)', marginBottom: 24, lineHeight: 1.5 }}>{message}</p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button onClick={onCancel} className="btn-ghost" style={{ fontSize: 12, padding: '8px 16px' }}>Cancel</button>
          <button onClick={onConfirm} style={{
            fontSize: 12, padding: '8px 16px', borderRadius: 6, border: 'none',
            background: '#dc2626', color: 'white', cursor: 'pointer', fontWeight: 500,
          }}>Confirm</button>
        </div>
      </div>
    </div>
  );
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
  const [inviteLink, setInviteLink] = useState<{ email: string; link: string } | null>(null);

  // Toast state
  const [toast, setToast] = useState('');
  const [toastError, setToastError] = useState('');

  // Checkbox / bulk state
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Confirm modal
  const [confirm, setConfirm] = useState<{ message: string; onConfirm: () => void } | null>(null);

  useEffect(() => {
    apiFetch('/api/clients')
      .then(r => setClients(r.data || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  function openDrawer() {
    setFirstName(''); setLastName(''); setEmail(''); setDrawerError('');
    setDrawerOpen(true);
  }
  function closeDrawer() { setDrawerOpen(false); setDrawerError(''); }

  function showToast(msg: string, isError = false) {
    if (isError) { setToastError(msg); setTimeout(() => setToastError(''), 3500); }
    else { setToast(msg); setTimeout(() => setToast(''), 3000); }
  }

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setDrawerError(''); setSubmitting(true);
    try {
      const res = await fetch('/api/clients', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName, lastName, email }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) { setDrawerError(data.error || 'Something went wrong'); return; }
      setClients(prev => [{ ...data.data, leo_enabled: true }, ...prev]);
      closeDrawer();
      if (data.inviteLink) setInviteLink({ email, link: data.inviteLink });
      else showToast(`Invite sent to ${email}`);
    } catch {
      setDrawerError('Network error — please try again');
    } finally {
      setSubmitting(false);
    }
  }

  // ── Leo toggle (single) ──────────────────────────────────────────────────────

  async function toggleLeo(id: string, newValue: boolean) {
    setClients(prev => prev.map(c => c.id === id ? { ...c, leo_enabled: newValue } : c));
    try {
      const res = await fetch(`/api/clients/${id}`, {
        method: 'PATCH', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leo_enabled: newValue }),
      });
      if (!res.ok) throw new Error();
    } catch {
      // rollback
      setClients(prev => prev.map(c => c.id === id ? { ...c, leo_enabled: !newValue } : c));
      showToast('Failed to update Leo — please try again', true);
    }
  }

  function handleRowToggle(id: string, currentValue: boolean) {
    if (!currentValue) {
      // turning off: confirm
      setConfirm({
        message: 'Turn Leo off for this client? They will no longer receive automated replies.',
        onConfirm: () => { setConfirm(null); toggleLeo(id, false); },
      });
    } else {
      toggleLeo(id, true);
    }
  }

  // ── Bulk Leo actions ─────────────────────────────────────────────────────────

  async function bulkSetLeo(ids: string[], newValue: boolean) {
    setClients(prev => prev.map(c => ids.includes(c.id) ? { ...c, leo_enabled: newValue } : c));
    try {
      const res = await fetch('/api/clients/leo', {
        method: 'PATCH', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids, leo_enabled: newValue }),
      });
      if (!res.ok) throw new Error();
      setSelected(new Set());
    } catch {
      setClients(prev => prev.map(c => ids.includes(c.id) ? { ...c, leo_enabled: !newValue } : c));
      showToast('Failed to update Leo — please try again', true);
    }
  }

  function handleBulkOff(ids: string[]) {
    setConfirm({
      message: `Turn Leo off for ${ids.length} client${ids.length !== 1 ? 's' : ''}? They will no longer receive automated replies.`,
      onConfirm: () => { setConfirm(null); bulkSetLeo(ids, false); },
    });
  }

  // ── Master toggle (column header) ───────────────────────────────────────────

  const filtered = clients.filter(c => {
    if (!search) return true;
    const q = search.toLowerCase();
    return c.full_name?.toLowerCase().includes(q) || c.email?.toLowerCase().includes(q);
  });

  const allLeoOn = filtered.length > 0 && filtered.every(c => c.leo_enabled);
  const filteredIds = filtered.map(c => c.id);

  function handleMasterToggle() {
    if (allLeoOn) {
      setConfirm({
        message: `Turn Leo off for all ${filtered.length} client${filtered.length !== 1 ? 's' : ''}? They will no longer receive automated replies.`,
        onConfirm: () => { setConfirm(null); bulkSetLeo(filteredIds, false); },
      });
    } else {
      bulkSetLeo(filteredIds, true);
    }
  }

  // ── Checkbox helpers ─────────────────────────────────────────────────────────

  const allChecked = filtered.length > 0 && filtered.every(c => selected.has(c.id));
  const someChecked = filtered.some(c => selected.has(c.id));

  function toggleRow(id: string) {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function toggleAll() {
    if (allChecked) {
      setSelected(prev => { const next = new Set(prev); filteredIds.forEach(id => next.delete(id)); return next; });
    } else {
      setSelected(prev => { const next = new Set(prev); filteredIds.forEach(id => next.add(id)); return next; });
    }
  }

  const selectedIds = filteredIds.filter(id => selected.has(id));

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
      {/* Confirm modal */}
      {inviteLink && <InviteLinkModal email={inviteLink.email} link={inviteLink.link} onClose={() => setInviteLink(null)} />}
      {confirm && <ConfirmModal message={confirm.message} onConfirm={confirm.onConfirm} onCancel={() => setConfirm(null)} />}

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
      {toastError && (
        <div style={{
          position: 'fixed', top: 20, right: 20, zIndex: 200,
          background: '#dc2626', color: '#fff',
          padding: '11px 18px', borderRadius: 8,
          fontSize: 13, boxShadow: '0 4px 16px rgba(0,0,0,0.18)',
          pointerEvents: 'none',
        }}>
          {toastError}
        </div>
      )}

      {/* Drawer overlay */}
      {drawerOpen && (
        <div onClick={closeDrawer} style={{ position: 'fixed', inset: 0, zIndex: 49, background: 'rgba(0,0,0,0.2)' }} />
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
          <p style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 6 }}>New Client</p>
          <h2 style={{ fontSize: 20, fontWeight: 600, color: 'var(--text)', letterSpacing: '-0.01em' }}>Add client</h2>
        </div>

        <form onSubmit={handleInvite} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', gap: 14, marginBottom: 24 }}>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>First Name</label>
              <input style={inputStyle} type="text" value={firstName} onChange={e => setFirstName(e.target.value)} placeholder="Jane" required autoFocus />
            </div>
            <div style={{ flex: 1 }}>
              <label style={labelStyle}>Last Name</label>
              <input style={inputStyle} type="text" value={lastName} onChange={e => setLastName(e.target.value)} placeholder="Smith" required />
            </div>
          </div>

          <div style={{ marginBottom: 32 }}>
            <label style={labelStyle}>Email Address</label>
            <input style={inputStyle} type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="jane@example.com" required />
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

          <button type="submit" disabled={submitting} className="btn-primary" style={{ width: '100%', padding: '11px', fontSize: 11, letterSpacing: '0.1em', opacity: submitting ? 0.6 : 1 }}>
            {submitting ? 'Sending…' : 'Send Invite'}
          </button>
          <button type="button" onClick={closeDrawer} className="btn-ghost" style={{ width: '100%', marginTop: 10, fontSize: 11 }}>Cancel</button>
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
          <button onClick={openDrawer} className="btn-primary" style={{ padding: '6px 14px', fontSize: 11, letterSpacing: '0.08em' }}>+ Add Client</button>
        </div>
      </div>

      <div style={{ padding: '20px 28px' }}>

        {/* Search */}
        <div style={{ maxWidth: 300, marginBottom: 18 }}>
          <div style={{ position: 'relative' }}>
            <span style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-4)', fontSize: 13, pointerEvents: 'none' }}>⌕</span>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search clients…" style={{ paddingLeft: 32, height: 34, fontSize: 13, borderRadius: 8 }} />
          </div>
        </div>

        {/* Bulk action bar */}
        {selectedIds.length > 0 && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 12,
            background: '#f8fafc', border: '1px solid var(--border)',
            borderRadius: 8, padding: '8px 14px', marginBottom: 12,
          }}>
            <span style={{ fontSize: 12, color: 'var(--text-2)', flex: 1 }}>
              {selectedIds.length} client{selectedIds.length !== 1 ? 's' : ''} selected
            </span>
            <button
              onClick={() => bulkSetLeo(selectedIds, true)}
              style={{ fontSize: 11, padding: '5px 12px', borderRadius: 5, border: '1px solid #16a34a', background: 'transparent', color: '#16a34a', cursor: 'pointer', fontWeight: 500 }}
            >
              Turn Leo On
            </button>
            <button
              onClick={() => handleBulkOff(selectedIds)}
              style={{ fontSize: 11, padding: '5px 12px', borderRadius: 5, border: '1px solid #dc2626', background: 'transparent', color: '#dc2626', cursor: 'pointer', fontWeight: 500 }}
            >
              Turn Leo Off
            </button>
          </div>
        )}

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
                  {/* Select-all checkbox */}
                  <th style={{ padding: '9px 12px 9px 16px', width: 32 }}>
                    <input
                      type="checkbox"
                      checked={allChecked}
                      ref={el => { if (el) el.indeterminate = someChecked && !allChecked; }}
                      onChange={toggleAll}
                      onClick={e => e.stopPropagation()}
                      style={{ cursor: 'pointer' }}
                    />
                  </th>
                  {['Client', 'Email', 'Phone', 'Conversations', 'Last Active'].map(h => (
                    <th key={h} style={{
                      padding: '9px 16px', textAlign: 'left',
                      fontSize: 11, fontWeight: 500, color: 'var(--text-3)',
                      letterSpacing: '0.04em', textTransform: 'uppercase',
                    }}>{h}</th>
                  ))}
                  {/* Leo column header with master toggle */}
                  <th style={{
                    padding: '9px 16px', textAlign: 'left',
                    fontSize: 11, fontWeight: 500, color: 'var(--text-3)',
                    letterSpacing: '0.04em', textTransform: 'uppercase',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      Leo
                      <LeoToggle enabled={allLeoOn} onChange={handleMasterToggle} />
                    </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((client, i) => {
                  const leoOff = client.leo_enabled === false;
                  return (
                    <tr
                      key={client.id}
                      onClick={() => router.push(`/dashboard/conversations?client=${client.id}`)}
                      style={{
                        borderBottom: i < filtered.length - 1 ? '1px solid var(--border)' : 'none',
                        cursor: 'pointer', transition: 'background 0.1s',
                        opacity: leoOff ? 0.55 : 1,
                        borderLeft: leoOff ? '3px solid #d97706' : '3px solid transparent',
                      }}
                      onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg)')}
                      onMouseLeave={e => (e.currentTarget.style.background = leoOff ? 'transparent' : 'white')}
                    >
                      {/* Row checkbox */}
                      <td style={{ padding: '12px 12px 12px 16px', width: 32 }}>
                        <input
                          type="checkbox"
                          checked={selected.has(client.id)}
                          onChange={() => toggleRow(client.id)}
                          onClick={e => e.stopPropagation()}
                          style={{ cursor: 'pointer' }}
                        />
                      </td>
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
                      <td style={{ padding: '12px 16px' }}>
                        <LeoToggle
                          enabled={client.leo_enabled !== false}
                          onChange={v => handleRowToggle(client.id, v)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
