'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/auth-client';

export default function DocumentsPage() {
  const router = useRouter();
  const [docs, setDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [viewing, setViewing] = useState<string | null>(null);

  async function load() {
    const res = await apiFetch('/api/documents/client-documents');
    setDocs(res.data || []);
  }

  useEffect(() => { load().finally(() => setLoading(false)); }, []);

  async function handleView(doc: any) {
    setViewing(doc.id);
    // Open the tab immediately on the user gesture — browsers block window.open after await
    const win = window.open('', '_blank');
    try {
      const res = await fetch(`/api/documents/${doc.id}/url`, {
        credentials: 'include',
      });
      const json = await res.json();
      if (json.url && win) {
        win.location.href = json.url;
      } else {
        win?.close();
      }
    } catch {
      win?.close();
    } finally {
      setViewing(null);
    }
  }

  function formatSize(bytes: number) {
    if (!bytes) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  // Group documents by client
  const filtered = docs.filter(d => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    const name = (d.client?.full_name || d.client?.email || '').toLowerCase();
    const file = (d.file_name || '').toLowerCase();
    return name.includes(q) || file.includes(q);
  });

  const grouped: Record<string, { client: any; items: any[] }> = {};
  for (const d of filtered) {
    const key = d.client_id || 'unknown';
    if (!grouped[key]) grouped[key] = { client: d.client, items: [] };
    grouped[key].items.push(d);
  }
  const groups = Object.values(grouped);

  return (
    <div style={{ padding: '52px 56px', maxWidth: 900 }}>
      <div className="animate-in">
        <span className="gold-line" />
        <h1 style={{ fontSize: 44, fontFamily: 'var(--font-serif)', fontWeight: 300, marginBottom: 6 }}>Client Documents</h1>
        <p style={{ fontSize: 12, color: 'var(--text-secondary)', letterSpacing: '0.06em', marginBottom: 36, textTransform: 'uppercase' }}>
          All files uploaded by clients across their conversations · Clients are notified when you view their documents
        </p>
      </div>

      {/* Search */}
      <div style={{ marginBottom: 32 }}>
        <input
          type="text"
          placeholder="Search by client name or filename…"
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{
            width: '100%', padding: '10px 16px', fontSize: 13,
            border: '1px solid var(--border)', borderRadius: 8,
            background: 'var(--bg-white)', color: 'var(--text)',
            outline: 'none', boxSizing: 'border-box',
          }}
        />
      </div>

      {loading ? (
        <p style={{ color: 'var(--text-muted)', fontSize: 12, letterSpacing: '0.08em' }}>Loading...</p>
      ) : groups.length === 0 ? (
        <div style={{ border: '1px solid var(--border)', padding: '48px 32px', textAlign: 'center' }}>
          <p style={{ fontSize: 20, fontFamily: 'var(--font-serif)', color: 'var(--text-secondary)', marginBottom: 8 }}>
            {search ? 'No documents match your search' : 'No client documents yet'}
          </p>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
            Documents appear here when clients upload files in their conversations
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }} className="animate-in">
          {groups.map(({ client, items }) => {
            const name = client?.full_name || client?.email || 'Unknown Client';
            const initial = name[0].toUpperCase();
            const email = client?.email || '';

            return (
              <div key={name} style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
                {/* Client header */}
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 14,
                  padding: '14px 20px', background: 'var(--bg-white)',
                  borderBottom: '1px solid var(--border)',
                }}>
                  <div style={{
                    width: 36, height: 36, borderRadius: '50%',
                    background: 'var(--bg)', border: '1px solid var(--border)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontFamily: 'var(--font-serif)', fontSize: 16, color: 'var(--gold)',
                    flexShrink: 0,
                  }}>
                    {initial}
                  </div>
                  <div>
                    <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--text)' }}>{name}</p>
                    {email && name !== email && (
                      <p style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 1 }}>{email}</p>
                    )}
                  </div>
                  <span style={{
                    marginLeft: 'auto', fontSize: 11, color: 'var(--text-muted)',
                    background: 'var(--bg)', border: '1px solid var(--border)',
                    borderRadius: 12, padding: '2px 10px',
                  }}>
                    {items.length} {items.length === 1 ? 'file' : 'files'}
                  </span>
                </div>

                {/* Document rows */}
                {items.map((doc: any, i: number) => (
                  <div key={doc.id} style={{
                    display: 'flex', alignItems: 'center', gap: 16,
                    padding: '12px 20px',
                    borderBottom: i < items.length - 1 ? '1px solid var(--border-subtle)' : 'none',
                    background: 'white',
                  }}>
                    {/* PDF icon */}
                    <div style={{
                      width: 32, height: 32, border: '1px solid var(--border)',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      flexShrink: 0, borderRadius: 4,
                    }}>
                      <span style={{ fontSize: 9, color: 'var(--gold)', letterSpacing: '0.04em', fontWeight: 700 }}>PDF</span>
                    </div>

                    {/* File info */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ fontSize: 12, color: 'var(--text)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {doc.file_name}
                      </p>
                      <p style={{ fontSize: 10, color: 'var(--text-muted)', marginTop: 2 }}>
                        {formatSize(doc.file_size)}
                        {doc.conversation?.subject ? ` · ${doc.conversation.subject}` : ''}
                        {doc.uploader_role === 'firm_user' ? ' · uploaded by advisor' : ''}
                        {' · '}{new Date(doc.created_at).toLocaleDateString()}
                      </p>
                    </div>

                    {/* Actions */}
                    <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                      <button
                        onClick={() => router.push(`/dashboard/conversations/${doc.conversation_id}`)}
                        style={{
                          fontSize: 10, color: 'var(--text-muted)', background: 'none',
                          border: '1px solid var(--border)', borderRadius: 5,
                          cursor: 'pointer', padding: '5px 10px', letterSpacing: '0.04em',
                        }}
                      >
                        Conversation
                      </button>
                      <button
                        onClick={() => handleView(doc)}
                        disabled={viewing === doc.id}
                        style={{
                          fontSize: 10, color: 'var(--gold)', background: 'none',
                          border: '1px solid rgba(201,169,110,0.4)', borderRadius: 5,
                          cursor: viewing === doc.id ? 'wait' : 'pointer',
                          padding: '5px 10px', letterSpacing: '0.04em',
                          opacity: viewing === doc.id ? 0.6 : 1,
                        }}
                      >
                        {viewing === doc.id ? 'Opening…' : 'View'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
