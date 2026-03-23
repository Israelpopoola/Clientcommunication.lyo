'use client';
import { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/auth-client';

const STATUS_FILTERS = ['all','active','pending_review','taken_over','resolved'];

export default function ConversationsPage() {
  const [conversations, setConversations] = useState<any[]>([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const filterRef = useRef(filter);

  useEffect(() => { filterRef.current = filter; }, [filter]);

  // Initial load + reload on filter change
  useEffect(() => {
    const q = filter !== 'all' ? `?status=${filter}` : '';
    setLoading(true);
    setError(null);
    apiFetch(`/api/conversations${q}`)
      .then(d => setConversations(d?.data?.conversations ?? []))
      .catch(err => setError(err?.message ?? 'Failed to load conversations'))
      .finally(() => setLoading(false));
  }, [filter]);

  // Background poll — reads filterRef so it always uses the current filter
  useEffect(() => {
    let timer: NodeJS.Timeout;
    const poll = async () => {
      const q = filterRef.current !== 'all' ? `?status=${filterRef.current}` : '';
      try {
        const res = await apiFetch(`/api/conversations${q}`);
        setConversations(res?.data?.conversations ?? []);
      } catch {}
      timer = setTimeout(poll, 4000);
    };
    timer = setTimeout(poll, 4000);
    return () => clearTimeout(timer);
  }, []);

  const statusStyle: Record<string, { bg: string; color: string }> = {
    active:         { bg: '#dcfce7', color: '#15803d' },
    pending_review: { bg: '#fef3c7', color: '#b45309' },
    taken_over:     { bg: '#dbeafe', color: '#1d4ed8' },
    resolved:       { bg: '#f3f4f6', color: '#6b7280' },
  };

  return (
    <div style={{ padding: '40px 48px', maxWidth: 1100 }}>
      <div style={{ marginBottom: 28 }}>
        <h1 style={{ fontSize: 22, fontWeight: 600, color: '#111827', marginBottom: 4 }}>Conversations</h1>
        <p style={{ fontSize: 13, color: '#6b7280' }}>{conversations.length} results</p>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 28, flexWrap: 'wrap' }}>
        {STATUS_FILTERS.map(s => (
          <button key={s} onClick={() => setFilter(s)} style={{
            padding: '6px 14px', fontSize: 12, fontWeight: filter === s ? 600 : 400,
            border: filter === s ? '1px solid #16a34a' : '1px solid #e5e7eb',
            borderRadius: 20, background: filter === s ? '#f0fdf4' : 'white',
            color: filter === s ? '#15803d' : '#6b7280',
            cursor: 'pointer', transition: 'all 0.12s',
          }}>
            {s.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      {error ? (
        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 8, padding: '14px 18px', color: '#dc2626', fontSize: 13 }}>
          ⚠ {error}
        </div>
      ) : loading ? (
        <p style={{ color: '#9ca3af', fontSize: 13 }}>Loading...</p>
      ) : conversations.length === 0 ? (
        <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, padding: '56px 32px', textAlign: 'center', background: 'white' }}>
          <p style={{ fontSize: 15, color: '#6b7280', marginBottom: 4 }}>No conversations found</p>
          <p style={{ fontSize: 12, color: '#9ca3af' }}>Adjust your filter or wait for clients to initiate contact</p>
        </div>
      ) : (
        <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, overflow: 'hidden', background: 'white' }}>
          {/* Header */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 160px 80px 120px 110px', padding: '10px 20px', borderBottom: '1px solid #f3f4f6', background: '#f9fafb' }}>
            {['Client', 'Subject', 'Msgs', 'Status', 'Last Active'].map(h => (
              <span key={h} style={{ fontSize: 11, color: '#6b7280', letterSpacing: '0.06em', textTransform: 'uppercase', fontWeight: 600 }}>{h}</span>
            ))}
          </div>
          {conversations.map((c: any, i: number) => {
            const badge = statusStyle[c.status] ?? { bg: '#f3f4f6', color: '#6b7280' };
            const name = c.client?.full_name || c.client?.email || 'Client';
            return (
              <Link key={c.id} href={`/dashboard/conversations/${c.id}`} style={{ textDecoration: 'none' }}>
                <div
                  style={{ display: 'grid', gridTemplateColumns: '1fr 160px 80px 120px 110px', padding: '14px 20px', alignItems: 'center', borderBottom: i < conversations.length - 1 ? '1px solid #f9fafb' : 'none', transition: 'background 0.1s' }}
                  onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = '#f9fafb'}
                  onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div style={{ width: 32, height: 32, borderRadius: '50%', background: '#f0fdf4', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 600, color: '#16a34a', flexShrink: 0 }}>
                      {(name[0] ?? 'C').toUpperCase()}
                    </div>
                    <div>
                      <p style={{ fontSize: 13, color: '#111827', fontWeight: 500 }}>{name}</p>
                      {c.client?.full_name && <p style={{ fontSize: 11, color: '#9ca3af' }}>{c.client.email}</p>}
                    </div>
                  </div>
                  <span style={{ fontSize: 12, color: '#6b7280', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.subject || '—'}</span>
                  <span style={{ fontSize: 12, color: '#6b7280' }}>{c.message_count || 0}</span>
                  <span style={{ padding: '3px 10px', borderRadius: 20, fontSize: 11, fontWeight: 500, background: badge.bg, color: badge.color, width: 'fit-content' }}>
                    {c.status.replace(/_/g, ' ')}
                  </span>
                  <span style={{ fontSize: 11, color: '#9ca3af' }}>
                    {new Date(c.updated_at).toLocaleDateString()}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
