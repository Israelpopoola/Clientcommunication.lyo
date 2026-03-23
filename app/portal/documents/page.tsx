'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { getStoredUser, clearToken, apiFetch } from '@/lib/auth-client';

interface ClientDocument {
  id: string;
  file_name: string;
  file_size: number;
  created_at: string;
  conversation_id: string;
  conversation_subject: string | null;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function PortalDocumentsPage() {
  const router = useRouter();
  const [documents, setDocuments] = useState<ClientDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState<string | null>(null);

  useEffect(() => {
    const user = getStoredUser();
    if (!user || user.role !== 'client') {
      router.replace('/portal');
      return;
    }
    apiFetch('/api/portal/documents')
      .then(res => setDocuments(res.documents || []))
      .catch(() => router.replace('/portal'))
      .finally(() => setLoading(false));
  }, []);

  async function handleDownload(docId: string) {
    setDownloading(docId);
    try {
      const res = await apiFetch(`/api/documents/${docId}/url`);
      window.open(res.url, '_blank');
    } catch (e: any) {
      alert(e.message || 'Failed to get download link');
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', fontFamily: 'var(--font)', display: 'flex', flexDirection: 'column' }}>
      {/* Top bar */}
      <div style={{
        position: 'sticky', top: 0, zIndex: 10,
        background: 'var(--bg-white)', borderBottom: '1px solid var(--border)',
        padding: '0 24px', height: 52,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div style={{ width: 26, height: 26, background: '#111', borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'white' }}>L</span>
          </div>
          <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--text)', letterSpacing: '-0.02em' }}>
            Client Portal
          </span>
          <div style={{ display: 'flex', gap: 2, marginLeft: 8 }}>
            <button
              onClick={() => router.push('/portal/chat')}
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                fontSize: 13, color: 'var(--text-2)', padding: '4px 10px', borderRadius: 6,
              }}
            >
              Chat
            </button>
            <button
              style={{
                background: 'var(--bg-active)', border: 'none', cursor: 'default',
                fontSize: 13, color: 'var(--text)', padding: '4px 10px', borderRadius: 6, fontWeight: 600,
              }}
            >
              Documents
            </button>
          </div>
        </div>
        <button
          onClick={() => { clearToken(); router.replace('/portal'); }}
          className="btn btn-ghost btn-sm"
        >
          Sign out
        </button>
      </div>

      {/* Content */}
      <div style={{ flex: 1, padding: '40px 24px', maxWidth: 740, margin: '0 auto', width: '100%' }}>
        <h1 style={{ fontSize: 22, fontWeight: 500, letterSpacing: '-0.03em', marginBottom: 8, color: 'var(--text)' }}>
          My Documents
        </h1>
        <p style={{ fontSize: 13, color: 'var(--text-3)', marginBottom: 32 }}>
          All files you've shared across your conversations.
        </p>

        {loading ? (
          <div style={{ color: 'var(--text-3)', fontSize: 13 }}>Loading…</div>
        ) : documents.length === 0 ? (
          <div style={{ padding: '56px 0', textAlign: 'center' }}>
            <div style={{ fontSize: 32, marginBottom: 12 }}>📂</div>
            <p style={{ fontSize: 14, color: 'var(--text-3)' }}>
              No documents yet. Attach a PDF in a conversation to get started.
            </p>
            <button
              onClick={() => router.push('/portal/chat')}
              style={{
                marginTop: 20, padding: '9px 20px', fontSize: 13,
                background: '#111', color: 'white', border: 'none',
                borderRadius: 8, cursor: 'pointer',
              }}
            >
              Go to Chat
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {documents.map(doc => (
              <div key={doc.id} style={{
                display: 'flex', alignItems: 'center', gap: 14,
                background: 'var(--bg-white)', border: '1px solid var(--border)',
                borderRadius: 8, padding: '14px 18px',
              }}>
                <div style={{ fontSize: 24, flexShrink: 0, lineHeight: 1 }}>📄</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {doc.file_name}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 3 }}>
                    {formatBytes(doc.file_size)}
                    {' · '}
                    {new Date(doc.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}
                    {doc.conversation_subject && (
                      <span style={{ color: 'var(--text-2)' }}> · {doc.conversation_subject}</span>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => handleDownload(doc.id)}
                  disabled={downloading === doc.id}
                  style={{
                    flexShrink: 0, padding: '7px 16px', fontSize: 12, fontWeight: 500,
                    background: 'var(--bg)', border: '1px solid var(--border)',
                    borderRadius: 6, cursor: 'pointer', color: 'var(--text)',
                    opacity: downloading === doc.id ? 0.5 : 1, transition: 'opacity 0.15s',
                  }}
                >
                  {downloading === doc.id ? 'Opening…' : 'Download'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
