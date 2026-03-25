'use client';
import { useEffect, useState, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { apiFetch } from '@/lib/auth-client';

export default function ConversationDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const [conversation, setConversation] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [acting, setActing] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const prevMessageCountRef = useRef(0);
  const isInitialLoadRef = useRef(true);
  const conversationIdRef = useRef(id as string);

  // Upload state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  // Delete state
  const [deleteModal, setDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Documents state
  const [documents, setDocuments] = useState<any[]>([]);

  // Confidence state
  const [firmThreshold, setFirmThreshold] = useState(0.7);
  const [highlightLowConf, setHighlightLowConf] = useState(true);

  useEffect(() => {
    const stored = localStorage.getItem('highlight_low_confidence');
    setHighlightLowConf(stored === null ? true : stored === 'true');
  }, []);

  async function load() {
    const [convResult, msgsResult, settingsResult, docsResult] = await Promise.allSettled([
      apiFetch(`/api/conversations/${id}`),
      apiFetch(`/api/conversations/${id}/messages`),
      apiFetch('/api/settings'),
      apiFetch(`/api/conversations/${id}/documents`),
    ]);

    if (convResult.status === 'fulfilled') {
      setConversation(convResult.value.data ?? null);
    }
    if (msgsResult.status === 'fulfilled') {
      setMessages(msgsResult.value.data || []);
    }
    if (settingsResult.status === 'fulfilled') {
      const threshold = settingsResult.value?.data?.confidence_threshold;
      if (threshold != null) setFirmThreshold(threshold);
    }
    if (docsResult.status === 'fulfilled') {
      setDocuments(docsResult.value.data || []);
    }
  }

  useEffect(() => { conversationIdRef.current = id as string; }, [id]);
  useEffect(() => { load().finally(() => setLoading(false)); }, [id]);
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const res = await fetch(`/api/conversations/${conversationIdRef.current}/messages`, {
          credentials: 'include',
        });
        if (!alive) return;
        if (res.ok) {
          const json = await res.json();
          if (json?.data) setMessages(json.data);
        }
      } catch {}
    };
    const interval = setInterval(poll, 4000);
    return () => { alive = false; clearInterval(interval); };
  }, []);
  useEffect(() => {
    const container = scrollContainerRef.current;
    const newCount = messages.length;
    const oldCount = prevMessageCountRef.current;
    prevMessageCountRef.current = newCount;

    if (newCount === 0) return;

    // On initial load: jump straight to bottom, no proximity check
    if (isInitialLoadRef.current) {
      isInitialLoadRef.current = false;
      bottomRef.current?.scrollIntoView({ behavior: 'instant' });
      return;
    }

    // Subsequent updates (polls): only scroll if new messages AND near the bottom
    if (newCount <= oldCount) return;
    if (!container) return;
    const distanceFromBottom = container.scrollHeight - container.scrollTop - container.clientHeight;
    if (distanceFromBottom < 120) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  async function handleAction(msgId: string, action: string, editedContent?: string) {
    setActing(msgId);
    const capturedEdit = editedContent;
    try {
      const payload = { action, edited_content: capturedEdit ?? null };
      console.log('[handleAction] sending', payload);
      const res = await fetch(`/api/messages/${msgId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Action failed');
      setEditingId(null);
      await load();
    } catch(err: any) {
      alert(err.message);
    } finally { setActing(null); }
  }

  async function handleTakeOver() {
    await apiFetch(`/api/conversations/${id}`, { method:'PATCH', body: JSON.stringify({ take_over:true }) });
    await load();
  }
  async function handleResolve() {
    await apiFetch(`/api/conversations/${id}`, { method:'PATCH', body: JSON.stringify({ status:'resolved' }) });
    await load();
  }

  async function handleUpload(file: File) {
    if (file.type !== 'application/pdf') {
      setUploadError('Only PDF files are supported.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError('File too large — max 10 MB.');
      return;
    }
    setUploadError('');
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('conversation_id', id as string);
      const res = await fetch('/api/documents/upload', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      await load();
    } catch (e: any) {
      setUploadError(e.message || 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function handleDeleteClick() {
    const docsCount = conversation?.documents_count ?? 0;
    if (docsCount > 0) {
      setDeleteModal(true);
    } else {
      if (!window.confirm('Delete this conversation? This cannot be undone.')) return;
      await performDelete();
    }
  }

  async function performDelete() {
    setDeleting(true);
    try {
      await apiFetch(`/api/conversations/${id}`, { method: 'DELETE' });
      router.replace('/dashboard/conversations');
    } catch (err: any) {
      alert(err.message || 'Delete failed');
      setDeleting(false);
      setDeleteModal(false);
    }
  }

  const statusBadge: Record<string,string> = {
    active:'badge-green', pending_review:'badge-amber', taken_over:'badge-blue', resolved:'badge-gray'
  };

  if (loading) return <div style={{ padding:52 }}><p style={{ color:'var(--text-muted)', fontSize:12, letterSpacing:'0.08em' }}>Loading...</p></div>;
  if (!conversation) return null;

  const pendingMessages = messages.filter(m => m.status === 'pending_approval' && m.sender_type === 'ai');
  const docsCount: number = conversation.documents_count ?? 0;

  return (
    <div style={{ display:'flex', height:'100vh', overflow:'hidden' }}>
      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="application/pdf"
        style={{ display: 'none' }}
        onChange={e => {
          const file = e.target.files?.[0];
          if (file) handleUpload(file);
        }}
      />

      {/* Delete confirmation modal */}
      {deleteModal && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 100,
          background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <div style={{
            background: 'white', borderRadius: 12, padding: '32px 28px', maxWidth: 420, width: '90%',
            boxShadow: '0 20px 60px rgba(0,0,0,0.15)',
          }}>
            <h3 style={{ fontSize: 17, fontFamily: 'var(--font-serif)', fontWeight: 400, marginBottom: 12 }}>
              Delete Conversation?
            </h3>
            <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.65, marginBottom: 24 }}>
              This conversation has <strong>{docsCount} attached {docsCount === 1 ? 'document' : 'documents'}</strong>. Deleting it will permanently remove {docsCount === 1 ? 'it' : 'them'}. This cannot be undone.
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                onClick={() => setDeleteModal(false)}
                disabled={deleting}
                className="btn-ghost"
                style={{ fontSize: 12 }}
              >
                Cancel
              </button>
              <button
                onClick={performDelete}
                disabled={deleting}
                className="btn-danger"
                style={{ padding: '8px 18px', fontSize: 12 }}
              >
                {deleting ? 'Deleting…' : 'Delete permanently'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main thread */}
      <div style={{ flex:1, display:'flex', flexDirection:'column', overflow:'hidden' }}>
        {/* Header */}
        <div style={{ padding:'28px 36px', borderBottom:'1px solid var(--border)', background:'var(--bg-white)', display:'flex', alignItems:'center', justifyContent:'space-between', flexShrink:0 }}>
          <div style={{ display:'flex', alignItems:'center', gap:16 }}>
            <button onClick={() => router.back()} style={{ color:'var(--text-muted)', fontSize:18, background:'none', border:'none', cursor:'pointer', lineHeight:1 }}>←</button>
            <div style={{ width:40, height:40, border:'1px solid var(--border)', display:'flex', alignItems:'center', justifyContent:'center' }}>
              <span style={{ fontFamily:'var(--font-serif)', fontSize:18, color:'var(--gold)' }}>
                {(conversation.client?.full_name || conversation.client?.email || 'C')[0].toUpperCase()}
              </span>
            </div>
            <div>
              <h2 style={{ fontSize:20, fontFamily:'var(--font-serif)', fontWeight:400 }}>
                {conversation.client?.full_name || conversation.client?.email}
              </h2>
              <p style={{ fontSize:11, color:'var(--text-muted)', letterSpacing:'0.04em' }}>{conversation.subject || 'No subject'}</p>
            </div>
          </div>
          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
            <span className={`badge ${statusBadge[conversation.status] || 'badge-gray'}`}>{conversation.status.replace('_',' ')}</span>
            {conversation.status !== 'resolved' && (
              <>
                {conversation.status !== 'taken_over' && (
                  <button className="btn-secondary" onClick={handleTakeOver} style={{ padding:'7px 16px', fontSize:10 }}>Take Over</button>
                )}
                <button className="btn-ghost" onClick={handleResolve} style={{ fontSize:10 }}>Resolve</button>
              </>
            )}
            {/* Attach PDF */}
            <button
              onClick={() => { setUploadError(''); fileInputRef.current?.click(); }}
              disabled={uploading}
              title="Attach PDF on behalf of client"
              style={{
                width: 34, height: 34, borderRadius: '50%',
                background: 'var(--bg)', border: '1px solid var(--border)',
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                opacity: uploading ? 0.5 : 1, transition: 'opacity 0.15s',
              }}
            >
              {uploading ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ animation: 'spin 1s linear infinite' }}>
                  <circle cx="12" cy="12" r="10" stroke="#999" strokeWidth="2" strokeDasharray="40 20" />
                </svg>
              ) : (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                  <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" stroke="#666" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </button>
            {/* Delete */}
            <button
              onClick={handleDeleteClick}
              title="Delete conversation"
              style={{
                width: 34, height: 34, borderRadius: '50%',
                background: 'var(--bg)', border: '1px solid var(--border)',
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'var(--red)',
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none">
                <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
          </div>
        </div>

        {uploadError && (
          <div style={{ padding: '8px 36px', background: 'rgba(239,68,68,0.06)', borderBottom: '1px solid rgba(239,68,68,0.15)', fontSize: 12, color: 'var(--red)' }}>
            {uploadError}
          </div>
        )}

        {/* Messages */}
        <div ref={scrollContainerRef} style={{ flex:1, overflowY:'auto', padding:'32px 36px', display:'flex', flexDirection:'column', gap:20 }}>
          {messages.map((m: any) => {
            const isClient = m.sender_type === 'client';
            const isAI = m.sender_type === 'ai';
            const isPending = m.status === 'pending_approval';
            const isSystem = m.source_type === 'system' || m.source_type === 'internal';
            const isLowConf = highlightLowConf && isAI && m.confidence_score != null && m.confidence_score < firmThreshold;
            const wasBypassed = m.client_bypassed_approval === true;

            // System messages rendered as centered pill notes
            if (isSystem) {
              return (
                <div key={m.id} style={{ textAlign: 'center', margin: '4px 0' }}>
                  <span style={{
                    display: 'inline-block', fontSize: 11, color: 'var(--text-muted)',
                    background: 'var(--bg)', border: '1px solid var(--border)',
                    borderRadius: 20, padding: '4px 14px', letterSpacing: '0.01em',
                  }}>
                    {m.content}
                  </span>
                </div>
              );
            }

            // Avatar circle for the sender
            const avatarLetter = isClient
              ? (conversation.client?.full_name || conversation.client?.email || 'C')[0].toUpperCase()
              : isAI ? 'L' : 'A';
            const avatarBg = isClient ? 'var(--border)' : isAI ? 'var(--text)' : '#c9a96e';
            const avatarColor = isAI ? 'var(--bg-white)' : 'var(--text)';
            const avatarFont = isAI ? "'Newsreader', serif" : undefined;

            // Border radius: tail on bottom-left for left-aligned, bottom-right for right-aligned
            const bubbleBr = isClient ? '4px 18px 18px 18px' : '18px 4px 18px 18px';

            return (
              <div key={m.id} style={{ display:'flex', flexDirection:'column', alignItems: isClient ? 'flex-start' : 'flex-end', gap:5, opacity: isPending ? 0.85 : 1 }}>
                {/* Row: avatar + bubble */}
                <div style={{ display:'flex', alignItems:'flex-end', gap:10, flexDirection: isClient ? 'row' : 'row-reverse' }}>
                  {/* Circular avatar */}
                  <div style={{
                    width: 32, height: 32, borderRadius: '50%',
                    background: avatarBg, color: avatarColor,
                    display:'flex', alignItems:'center', justifyContent:'center',
                    fontSize: isAI ? 13 : 12, fontWeight: isAI ? 400 : 600,
                    fontFamily: avatarFont, fontStyle: isAI ? 'italic' : undefined,
                    flexShrink: 0,
                  }}>
                    {avatarLetter}
                  </div>

                  {/* Bubble */}
                  <div style={{
                    maxWidth: 420,
                    background: isClient ? '#f0efeb' : isPending ? 'rgba(217,119,6,0.04)' : 'var(--bg-white)',
                    border: `1px solid ${isPending ? 'rgba(217,119,6,0.3)' : 'var(--border)'}`,
                    borderRadius: bubbleBr,
                    padding:'11px 15px',
                    ...(isLowConf ? { borderLeft: '3px solid rgba(220,38,38,0.45)' } : {}),
                  }}>
                    {editingId === m.id ? (
                      <textarea value={editContent} onChange={e => setEditContent(e.target.value)}
                        style={{ minHeight:80, background:'transparent', border:'none', padding:0, resize:'vertical', fontSize:13, width:'100%' }}
                      />
                    ) : (
                      m.content.split('\n').filter((l: string) => l.trim()).map((para: string, pi: number, arr: string[]) => (
                        <p key={pi} style={{ fontSize:13, color:'var(--text)', lineHeight:1.75, margin: pi < arr.length - 1 ? '0 0 8px' : 0 }}>
                          {para}
                        </p>
                      ))
                    )}
                  </div>
                </div>

                {/* Meta row: time + badges */}
                <div style={{ display:'flex', alignItems:'center', gap:6, paddingLeft: isClient ? 42 : 0, paddingRight: isClient ? 0 : 42, flexWrap:'wrap', flexDirection: isClient ? 'row' : 'row-reverse' }}>
                  <span style={{ fontSize:10, color:'var(--text-muted)' }}>{new Date(m.created_at).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })}</span>
                  {isAI && m.confidence_score !== null && (
                    <span style={{ fontSize:10, color:'var(--gold)', letterSpacing:'0.04em' }}>
                      {Math.round(m.confidence_score * 100)}%
                    </span>
                  )}
                  {isPending && <span className="badge badge-amber">Pending Approval</span>}
                  {m.is_flagged && <span className="badge badge-red">⚑ Flagged</span>}
                  {isLowConf && (
                    <span style={{
                      fontSize: 9, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase',
                      color: '#dc2626', background: 'rgba(220,38,38,0.08)',
                      border: '1px solid rgba(220,38,38,0.2)', borderRadius: 4, padding: '2px 6px',
                    }}>Low confidence</span>
                  )}
                  {wasBypassed && (
                    <span style={{
                      fontSize: 9, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase',
                      color: '#d97706', background: 'rgba(217,119,6,0.08)',
                      border: '1px solid rgba(217,119,6,0.2)', borderRadius: 4, padding: '2px 6px',
                    }}>Client chose to see this</span>
                  )}
                </div>

                {isAI && m.flag_reason && (
                  <div style={{ maxWidth:420, marginLeft: isClient ? 42 : 0, marginRight: isClient ? 0 : 42, background:'rgba(220,38,38,0.06)', border:'1px solid rgba(220,38,38,0.15)', borderRadius:10, padding:'7px 12px', fontSize:12, color:'var(--red)' }}>
                    ⚑ {m.flag_reason}
                  </div>
                )}

                {/* Approval actions */}
                {isPending && isAI && (
                  <div style={{ display:'flex', gap:8, paddingRight: 42 }}>
                    {editingId === m.id ? (
                      <>
                        <button className="btn-primary" style={{ padding:'7px 16px', fontSize:10 }}
                          onClick={() => handleAction(m.id, 'approve', editContent)} disabled={acting === m.id}>
                          {acting === m.id ? 'Sending...' : 'Send Edited'}
                        </button>
                        <button className="btn-ghost" onClick={() => setEditingId(null)} style={{ fontSize:10 }}>Cancel</button>
                      </>
                    ) : (
                      <>
                        <button className="btn-primary" style={{ padding:'7px 16px', fontSize:10 }}
                          onClick={() => handleAction(m.id, 'approve')} disabled={!!acting}>
                          {acting === m.id ? '...' : 'Approve & Send'}
                        </button>
                        <button className="btn-secondary" style={{ padding:'7px 16px', fontSize:10 }}
                          onClick={() => { setEditingId(m.id); setEditContent(m.content); }}>
                          Edit
                        </button>
                        <button className="btn-danger" style={{ padding:'7px 16px', fontSize:10 }}
                          onClick={() => handleAction(m.id, 'reject')} disabled={!!acting}>
                          Reject
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Right panel */}
      <div style={{ width:260, borderLeft:'1px solid var(--border)', padding:'28px 24px', overflowY:'auto', background:'var(--bg-white)', flexShrink:0 }}>
        <span className="gold-line" style={{ width:24 }} />
        <h3 style={{ fontSize:18, fontFamily:'var(--font-serif)', fontWeight:400, marginBottom:20 }}>Details</h3>

        {[
          { label:'Client', value: conversation.client?.full_name || '—' },
          { label:'Email', value: conversation.client?.email || '—' },
          { label:'Status', value: conversation.status.replace('_',' ') },
          { label:'Messages', value: conversation.message_count || 0 },
          { label:'AI Handled', value: conversation.ai_handled_count || 0 },
          { label:'Firm Handled', value: conversation.firm_handled_count || 0 },
          { label:'Documents', value: docsCount },
          { label:'Created', value: new Date(conversation.created_at).toLocaleDateString() },
        ].map(({ label, value }) => (
          <div key={label} style={{ marginBottom:16 }}>
            <p style={{ fontSize:10, color:'var(--text-muted)', letterSpacing:'0.1em', textTransform:'uppercase', marginBottom:3 }}>{label}</p>
            <p style={{ fontSize:12, color:'var(--text-secondary)' }}>{value}</p>
          </div>
        ))}

        {pendingMessages.length > 0 && (
          <div style={{ marginTop:28, padding:'14px', background:'rgba(201,169,110,0.06)', border:'1px solid var(--gold-line)' }}>
            <p style={{ fontSize:10, color:'var(--gold)', letterSpacing:'0.1em', textTransform:'uppercase', fontWeight:600, marginBottom:4 }}>
              {pendingMessages.length} Pending Approval
            </p>
            <p style={{ fontSize:11, color:'var(--text-secondary)' }}>Review AI responses above</p>
          </div>
        )}

        {/* Documents panel */}
        <div style={{ marginTop:28 }}>
          <p style={{ fontSize:10, color:'var(--text-muted)', letterSpacing:'0.1em', textTransform:'uppercase', fontWeight:600, marginBottom:12 }}>Documents</p>
          {documents.length === 0 ? (
            <p style={{ fontSize:11, color:'var(--text-muted)' }}>No documents attached.</p>
          ) : (
            <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
              {documents.map((doc: any) => (
                <div key={doc.id} style={{ border:'1px solid var(--border)', borderRadius:6, padding:'8px 10px', background:'var(--bg)' }}>
                  <p style={{ fontSize:11, color:'var(--text)', fontWeight:500, marginBottom:2, wordBreak:'break-word' }}>{doc.file_name}</p>
                  <p style={{ fontSize:10, color:'var(--text-muted)', marginBottom:6 }}>
                    {doc.file_size ? `${(doc.file_size / 1024).toFixed(0)} KB · ` : ''}
                    {new Date(doc.created_at).toLocaleDateString()}
                    {doc.uploader_role === 'firm_user' ? ' · by advisor' : ''}
                  </p>
                  <button
                    onClick={async () => {
                      const win = window.open('', '_blank');
                      try {
                        const res = await fetch(`/api/documents/${doc.id}/url`, {
                          credentials: 'include',
                        });
                        const json = await res.json();
                        if (json.url && win) { win.location.href = json.url; } else { win?.close(); }
                      } catch { win?.close(); }
                    }}
                    style={{ fontSize:10, color:'var(--gold)', background:'none', border:'none', cursor:'pointer', padding:0, letterSpacing:'0.04em' }}
                  >
                    Download
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
