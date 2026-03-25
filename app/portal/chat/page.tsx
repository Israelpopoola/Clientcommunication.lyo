'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { getStoredUser, clearToken, apiFetch } from '@/lib/auth-client';

interface Message {
  id: string;
  sender_type: 'client' | 'ai' | 'firm_user';
  content: string;
  status: string;
  created_at: string;
  channel?: string;
  confidence_score?: number | null;
  client_bypassed_approval?: boolean;
}

interface Conversation {
  id: string;
  subject: string;
  status: string;
  channel: string;
  created_at: string;
  updated_at: string;
  messages: Message[];
}

const STATUS_MESSAGES = [
  'Checking knowledge base...',
  'Reviewing your documents...',
  'Verifying findings...',
];

// Any pending_approval AI message shows as a "waiting for advisor" bubble unless bypassed
function isHeld(msg: Message): boolean {
  return msg.sender_type === 'ai' && msg.status === 'pending_approval' && !msg.client_bypassed_approval;
}

function HeldMessageBubble({ msg, windowSecs, onBypass }: {
  msg: Message;
  windowSecs: number;
  onBypass: (id: string) => void;
}) {
  const initialRemaining = Math.max(
    0,
    windowSecs - Math.floor((Date.now() - new Date(msg.created_at).getTime()) / 1000),
  );
  const [remaining, setRemaining] = useState(initialRemaining);

  useEffect(() => {
    if (remaining <= 0) return;
    const t = setInterval(() => setRemaining(r => Math.max(0, r - 1)), 1000);
    return () => clearInterval(t);
  }, []);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', marginBottom: 20 }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }}>
        <SenderIcon type="ai" />
        <div style={{
          maxWidth: 420,
          background: 'var(--bg-white)',
          border: '1px solid var(--border)',
          borderRadius: '4px 18px 18px 18px',
          padding: '12px 15px',
          fontSize: 13,
          color: 'var(--text-3)',
          fontStyle: 'italic',
          fontFamily: "'Newsreader', serif",
        }}>
          Waiting for your advisor to review this response…
          {remaining > 0 && (
            <span style={{ fontSize: 11, display: 'block', marginTop: 4, color: 'var(--text-4)', fontFamily: "'Inter', sans-serif", fontStyle: 'normal' }}>
              You can override in {remaining}s
            </span>
          )}
        </div>
      </div>
      {remaining === 0 && (
        <button
          onClick={() => onBypass(msg.id)}
          style={{
            marginTop: 6, marginLeft: 42, fontSize: 11,
            color: 'var(--text-3)', background: 'none', border: 'none',
            cursor: 'pointer', textDecoration: 'underline', padding: 0,
            letterSpacing: '0.04em',
          }}
        >
          See anyway
        </button>
      )}
    </div>
  );
}

function relativeTime(iso: string) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return 'now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatDate(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return 'Today';
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

function clusterMessages(messages: Message[]) {
  const clusters: { sender: string; msgs: Message[] }[] = [];
  for (const msg of messages) {
    const last = clusters[clusters.length - 1];
    if (last && last.sender === msg.sender_type) {
      last.msgs.push(msg);
    } else {
      clusters.push({ sender: msg.sender_type, msgs: [msg] });
    }
  }
  return clusters;
}

function withDateSeparators(messages: Message[]) {
  const result: (Message | { type: 'date'; label: string; id: string })[] = [];
  let lastDate = '';
  for (const msg of messages) {
    const d = new Date(msg.created_at).toDateString();
    if (d !== lastDate) {
      result.push({ type: 'date', label: formatDate(msg.created_at), id: `sep-${d}` });
      lastDate = d;
    }
    result.push(msg);
  }
  return result;
}

function SenderIcon({ type }: { type: string }) {
  if (type === 'ai') return (
    <div style={{
      width: 32, height: 32, borderRadius: '50%',
      background: 'var(--text)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: 13, color: 'var(--bg)', flexShrink: 0,
      fontFamily: "'Newsreader', serif", fontStyle: 'italic',
    }}>L</div>
  );
  if (type === 'firm_user') return (
    <div style={{
      width: 32, height: 32, borderRadius: '50%',
      background: 'var(--border)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: 12, fontWeight: 600, color: 'var(--text-2)', flexShrink: 0,
    }}>A</div>
  );
  return null;
}

function MessageCluster({ cluster }: { cluster: { sender: string; msgs: Message[] } }) {
  const isClient = cluster.sender === 'client';
  const last = cluster.msgs[cluster.msgs.length - 1];
  const total = cluster.msgs.length;

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: isClient ? 'flex-end' : 'flex-start',
      marginBottom: 16,
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10 }}>
        {!isClient && <SenderIcon type={cluster.sender} />}

        <div style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 3,
          alignItems: isClient ? 'flex-end' : 'flex-start',
        }}>
          {cluster.msgs.map((msg, i) => {
            const isFirst = i === 0;
            const isLast = i === total - 1;

            // Bubble corner shaping: small corner near the "tail" side
            let br: string;
            if (isClient) {
              if (total === 1)      br = '18px 18px 4px 18px';
              else if (isFirst)    br = '18px 18px 18px 18px';
              else if (isLast)     br = '18px 4px 4px 18px';
              else                 br = '18px 4px 4px 18px';
            } else {
              if (total === 1)      br = '4px 18px 18px 18px';
              else if (isFirst)    br = '18px 18px 18px 18px';
              else if (isLast)     br = '4px 18px 18px 18px';
              else                 br = '4px 18px 18px 18px';
            }

            return (
              <div key={msg.id} style={{
                maxWidth: 420,
                background: isClient ? '#e8e8e3' : 'var(--bg-white)',
                border: isClient ? 'none' : '1px solid var(--border)',
                borderRadius: br,
                padding: '10px 15px',
                fontSize: 14,
                lineHeight: 1.65,
                color: 'var(--text)',
                fontFamily: "'Inter', sans-serif",
              }}>
                {msg.content.split('\n').filter(l => l.trim()).map((para, j, arr) => (
                  <p key={j} style={{ margin: j < arr.length - 1 ? '0 0 8px' : 0 }}>
                    {para}
                  </p>
                ))}
                {msg.channel === 'whatsapp' && (
                  <span style={{ fontSize: 10, color: 'var(--text-3)', marginLeft: 4 }}>· via WhatsApp</span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Timestamp */}
      <div style={{ marginTop: 5, marginLeft: isClient ? 0 : 42, marginRight: isClient ? 0 : 0 }}>
        <span style={{
          fontSize: 11,
          color: 'var(--text-4)',
          fontFamily: "'Newsreader', serif",
          fontStyle: 'italic',
        }}>{relativeTime(last.created_at)}</span>
      </div>
    </div>
  );
}

export default function PortalChatPage() {
  const router = useRouter();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<any>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  // Confidence & typing state
  const [firmThreshold, setFirmThreshold] = useState(0.7);
  const [approvalWindowSecs, setApprovalWindowSecs] = useState(90);
  const [waitingForLeo, setWaitingForLeo] = useState(false);
  const [statusIdx, setStatusIdx] = useState(0);

  const active = conversations.find(c => c.id === activeId) || null;
  const activeIdRef = useRef<string | null>(null);
  activeIdRef.current = activeId;
  const waitingForLeoRef = useRef(false);
  waitingForLeoRef.current = waitingForLeo;
  const messageSentAtRef = useRef<number>(0);

  // Reset waiting state when conversation changes
  useEffect(() => { setWaitingForLeo(false); }, [activeId]);

  // Rotate status text while waiting for Leo
  useEffect(() => {
    if (!waitingForLeo) { setStatusIdx(0); return; }
    const id = setInterval(() => setStatusIdx(i => (i + 1) % STATUS_MESSAGES.length), 2000);
    return () => clearInterval(id);
  }, [waitingForLeo]);

  // Safety: clear after 30s in case Leo fails silently
  useEffect(() => {
    if (!waitingForLeo) return;
    const t = setTimeout(() => setWaitingForLeo(false), 30000);
    return () => clearTimeout(t);
  }, [waitingForLeo]);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/portal/conversations');
      const convs: Conversation[] = res.conversations || [];
      setConversations(convs);
      setProfile(res.profile);
      if (res.confidence_threshold != null) setFirmThreshold(res.confidence_threshold);
      if (res.approval_window_secs != null) setApprovalWindowSecs(res.approval_window_secs);
      if (!activeIdRef.current && convs.length > 0) {
        setActiveId(convs[0].id);
      }
      // Clear typing indicator only when an AI message arrives newer than when the client sent
      if (waitingForLeoRef.current) {
        const activeConv = convs.find(c => c.id === activeIdRef.current);
        if (activeConv) {
          const hasNewAiMsg = activeConv.messages.some(
            m => m.sender_type !== 'client' &&
              new Date(m.created_at).getTime() > messageSentAtRef.current
          );
          if (hasNewAiMsg) setWaitingForLeo(false);
        }
      }
    } catch {
      router.replace('/portal');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const user = getStoredUser();
    if (!user || user.role !== 'client') {
      router.replace('/portal');
      return;
    }
    load();
  }, []);

  useEffect(() => {
    const id = setInterval(load, 4000);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [active?.messages?.length]);

  async function handleSend() {
    if (!input.trim() || sending) return;
    const text = input.trim();
    setInput('');
    if (textareaRef.current) { textareaRef.current.style.height = '44px'; }
    setSending(true);
    messageSentAtRef.current = Date.now();
    setWaitingForLeo(true);

    const temp: Message = {
      id: `tmp-${Date.now()}`, sender_type: 'client', content: text,
      status: 'sent', created_at: new Date().toISOString(),
    };
    setConversations(prev => prev.map(c =>
      c.id === activeId ? { ...c, messages: [...c.messages, temp] } : c
    ));

    try {
      const saved = await apiFetch('/api/portal/conversations', {
        method: 'POST',
        body: JSON.stringify({ conversation_id: activeId, content: text }),
      });
      await load();

      fetch('/api/messages/process', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ messageId: saved.message.id }),
      }).then(() => setTimeout(load, 3000)).catch(() => {});
    } catch {
      setConversations(prev => prev.map(c =>
        c.id === activeId ? { ...c, messages: c.messages.filter(m => m.id !== temp.id) } : c
      ));
      setWaitingForLeo(false);
    } finally {
      setSending(false);
    }
  }

  async function handleBypass(msgId: string) {
    try {
      await fetch(`/api/messages/${msgId}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ client_bypassed_approval: true }),
      });
      await load();
    } catch {
      // fail silently — next poll will catch it
    }
  }

  async function handleUpload(file: File) {
    if (!activeId) return;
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
      formData.append('conversation_id', activeId);

      const res = await fetch('/api/documents/upload', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');

      const confirmMsg: Message = {
        id: `doc-${data.document.id}`,
        sender_type: 'client',
        content: `📄 ${data.document.file_name} uploaded. Leo will reference this document in my replies.`,
        status: 'sent',
        created_at: new Date().toISOString(),
      };
      setConversations(prev => prev.map(c =>
        c.id === activeId ? { ...c, messages: [...c.messages, confirmMsg] } : c
      ));
    } catch (e: any) {
      setUploadError(e.message || 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  // Build render list: date separators, held messages, clusters
  // Rules: client messages always show; ai rejected = hidden; ai pending_approval = held bubble;
  // ai sent/edited_sent = normal; firm_user messages = shown after takeover
  const visibleMessages = active
    ? active.messages.filter(m => {
        if (m.sender_type === 'client') return true;
        if (m.sender_type === 'ai') return m.status !== 'rejected';
        return true; // firm_user (manual advisor replies)
      })
    : [];

  const items = withDateSeparators(visibleMessages);
  const allClusters: any[] = [];
  let buf: Message[] = [];

  for (const item of items) {
    if ('type' in item) {
      if (buf.length) { allClusters.push({ type: 'cluster', data: clusterMessages(buf) }); buf = []; }
      allClusters.push({ type: 'date', label: item.label, id: item.id });
    } else {
      const msg = item as Message;
      if (isHeld(msg)) {
        if (buf.length) { allClusters.push({ type: 'cluster', data: clusterMessages(buf) }); buf = []; }
        allClusters.push({ type: 'held', msg });
      } else {
        buf.push(msg);
      }
    }
  }
  if (buf.length) allClusters.push({ type: 'cluster', data: clusterMessages(buf) });

  if (loading) return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <span style={{ fontSize: 13, color: 'var(--text-3)', fontFamily: "'Newsreader', serif", fontStyle: 'italic' }}>Loading…</span>
    </div>
  );

  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', fontFamily: "'Inter', sans-serif", display: 'flex', flexDirection: 'column' }}>

      {/* Top bar */}
      <div style={{
        position: 'sticky', top: 0, zIndex: 10,
        background: 'var(--bg)',
        borderBottom: '1px solid #e8e8e3',
        padding: '0 32px', height: 56,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
          {/* Wordmark */}
          <span style={{
            fontFamily: "'Newsreader', serif",
            fontStyle: 'italic',
            fontSize: 20,
            color: 'var(--text)',
            letterSpacing: '-0.01em',
          }}>
            Ly&#333; CC
          </span>

          <div style={{ display: 'flex', gap: 0, borderLeft: '1px solid #e8e8e3', paddingLeft: 24 }}>
            <button
              style={{
                background: 'none', border: 'none', cursor: 'default',
                fontSize: 12, color: 'var(--text)', padding: '4px 12px 4px 0',
                fontWeight: 500, letterSpacing: '0.06em', textTransform: 'uppercase',
              }}
            >
              Chat
            </button>
            <button
              onClick={() => router.push('/portal/documents')}
              style={{
                background: 'none', border: 'none', cursor: 'pointer',
                fontSize: 12, color: 'var(--text-3)', padding: '4px 0 4px 12px',
                letterSpacing: '0.06em', textTransform: 'uppercase',
              }}
            >
              Documents
            </button>
          </div>

          {conversations.length > 1 && (
            <div style={{ position: 'relative' }}>
              <button
                onClick={() => setMenuOpen(o => !o)}
                style={{
                  background: 'none', border: '1px solid #e8e8e3',
                  padding: '5px 12px', fontSize: 12, color: 'var(--text-2)', cursor: 'pointer',
                  display: 'flex', alignItems: 'center', gap: 6,
                  letterSpacing: '0.02em',
                }}
              >
                {active?.subject?.slice(0, 30) || 'Conversations'}
                <span style={{ fontSize: 9, color: 'var(--text-4)' }}>▼</span>
              </button>
              {menuOpen && (
                <div style={{
                  position: 'absolute', top: '100%', left: 0, marginTop: 4,
                  background: 'var(--bg-white)', border: '1px solid #e8e8e3',
                  boxShadow: '0 8px 32px rgba(0,0,0,0.06)', minWidth: 240, zIndex: 20,
                  overflow: 'hidden',
                }}>
                  {conversations.map(c => (
                    <button key={c.id} onClick={() => { setActiveId(c.id); setMenuOpen(false); }}
                      style={{
                        width: '100%', textAlign: 'left', padding: '12px 16px',
                        background: c.id === activeId ? 'var(--bg)' : 'var(--bg-white)',
                        border: 'none', cursor: 'pointer', fontSize: 13,
                        borderBottom: '1px solid #f5f3f0', color: 'var(--text)',
                      }}>
                      {c.subject || 'Conversation'}
                      <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 2 }}>
                        {c.messages.length} messages · {relativeTime(c.updated_at)}
                      </div>
                    </button>
                  ))}
                  <button
                    onClick={() => { setActiveId(null); setMenuOpen(false); }}
                    style={{ width: '100%', padding: '10px 16px', background: 'var(--bg-white)', border: 'none', cursor: 'pointer', fontSize: 12, color: 'var(--text-3)', textAlign: 'left' }}>
                    + New conversation
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 6, height: 6, background: 'var(--text)', borderRadius: '50%' }} />
            <span style={{ fontSize: 11, color: 'var(--text-2)', letterSpacing: '0.04em' }}>Leo is online</span>
          </div>
          <button
            onClick={() => { clearToken(); router.replace('/portal'); }}
            style={{
              background: 'none', border: 'none', cursor: 'pointer',
              fontSize: 11, color: 'var(--text-3)', letterSpacing: '0.06em',
              textTransform: 'uppercase', padding: 0,
            }}
          >
            Sign out
          </button>
        </div>
      </div>

      {/* Chat area */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '40px 0' }}>
        <div style={{ maxWidth: 660, margin: '0 auto', padding: '0 32px' }}>

          {allClusters.length === 0 ? (
            /* Empty state */
            <div style={{ paddingTop: 64, display: 'flex', flexDirection: 'column', alignItems: 'flex-start' }}>
              <div style={{ marginBottom: 36 }}>
                <h2 style={{
                  fontFamily: "'Newsreader', serif",
                  fontStyle: 'italic',
                  fontSize: 28,
                  fontWeight: 400,
                  color: 'var(--text)',
                  marginBottom: 12,
                  letterSpacing: '-0.01em',
                }}>
                  Hi {profile?.full_name?.split(' ')[0] || 'there'}.
                </h2>
                <p style={{ fontSize: 14, color: 'var(--text-2)', lineHeight: 1.8, maxWidth: 400 }}>
                  I&apos;m Leo. Ask me anything about your taxes or account and I&apos;ll get back to you instantly. Your advisor reviews everything.
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {[
                  'Can I deduct my home office?',
                  'When are my quarterly taxes due?',
                  'What documents do I need for my return?',
                ].map(q => (
                  <button
                    key={q}
                    onClick={() => setInput(q)}
                    style={{
                      background: 'var(--bg-white)',
                      border: '1px solid #e8e8e3',
                      padding: '12px 18px',
                      fontSize: 13,
                      color: 'var(--text-2)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'border-color 0.15s, color 0.15s',
                      fontFamily: "'Inter', sans-serif",
                    }}
                    onMouseEnter={e => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--text)'; (e.currentTarget as HTMLElement).style.color = 'var(--text)'; }}
                    onMouseLeave={e => { (e.currentTarget as HTMLElement).style.borderColor = 'var(--border)'; (e.currentTarget as HTMLElement).style.color = 'var(--text-2)'; }}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {allClusters.map((item, i) => {
                if (item.type === 'date') return (
                  <div key={item.id} style={{ textAlign: 'center', margin: '28px 0 16px' }}>
                    <span style={{
                      fontSize: 10,
                      color: 'var(--text-4)',
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                      fontFamily: "'Newsreader', serif",
                      fontStyle: 'italic',
                    }}>
                      {item.label}
                    </span>
                  </div>
                );

                if (item.type === 'held') {
                  const msg = item.msg as Message;
                  return (
                    <HeldMessageBubble
                      key={msg.id}
                      msg={msg}
                      windowSecs={approvalWindowSecs}
                      onBypass={handleBypass}
                    />
                  );
                }

                return (
                  <div key={i} style={{ marginBottom: 20 }}>
                    {item.data.map((cluster: any, j: number) => (
                      <MessageCluster key={j} cluster={cluster} />
                    ))}
                  </div>
                );
              })}

              {/* Typing indicator */}
              {waitingForLeo && (
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, marginBottom: 20 }}>
                  <SenderIcon type="ai" />
                  <div style={{
                    background: 'var(--bg-white)',
                    border: '1px solid var(--border)',
                    borderRadius: '4px 18px 18px 18px',
                    padding: '10px 15px',
                    fontSize: 13,
                    color: 'var(--text-3)',
                    fontStyle: 'italic',
                    fontFamily: "'Newsreader', serif",
                    minWidth: 180,
                  }}>
                    {STATUS_MESSAGES[statusIdx]}
                  </div>
                </div>
              )}
            </>
          )}
          <div ref={bottomRef} />
        </div>
      </div>

      {/* Status strip */}
      {active?.status === 'pending_review' && (
        <div style={{ background: 'var(--bg-hover)', borderTop: '1px solid #e8e8e3', padding: '8px 32px', textAlign: 'center' }}>
          <span style={{ fontSize: 11, color: 'var(--text-2)', letterSpacing: '0.04em' }}>
            Your advisor is reviewing this conversation
          </span>
        </div>
      )}
      {active?.status === 'taken_over' && (
        <div style={{ background: 'var(--border)', borderTop: '1px solid #d1d1ce', padding: '8px 32px', textAlign: 'center' }}>
          <span style={{ fontSize: 11, color: 'var(--text-2)', letterSpacing: '0.04em' }}>
            Your advisor has joined this conversation
          </span>
        </div>
      )}

      {/* Input */}
      <div style={{
        background: 'var(--bg-white)',
        borderTop: '1px solid #e8e8e3',
        padding: '16px 32px 20px',
      }}>
        <div style={{ maxWidth: 660, margin: '0 auto' }}>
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
          {uploadError && (
            <div style={{ marginBottom: 10, fontSize: 12, color: '#9f403d', textAlign: 'center' }}>
              {uploadError}
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
            {/* Paperclip button */}
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading || !activeId}
              title="Attach PDF"
              style={{
                width: 44, height: 44, flexShrink: 0,
                background: 'transparent', border: '1px solid #e8e8e3',
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                opacity: uploading ? 0.4 : 1, transition: 'opacity 0.15s',
              }}
            >
              {uploading ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" style={{ animation: 'spin 1s linear infinite' }}>
                  <circle cx="12" cy="12" r="10" stroke="#9e9d9a" strokeWidth="2" strokeDasharray="40 20" />
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                  <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48" stroke="#9e9d9a" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              )}
            </button>
            <textarea
              ref={textareaRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend(); }
              }}
              onInput={e => {
                const el = e.target as HTMLTextAreaElement;
                el.style.height = 'auto';
                el.style.height = Math.min(el.scrollHeight, 140) + 'px';
              }}
              placeholder="Ask Leo anything…"
              rows={1}
              style={{
                flex: 1, resize: 'none', minHeight: 44, maxHeight: 140,
                padding: '12px 16px', fontSize: 14,
                lineHeight: 1.5, border: '1px solid #e8e8e3',
                background: 'var(--bg)', outline: 'none', fontFamily: "'Inter', sans-serif",
                color: 'var(--text)',
                transition: 'border-color 0.2s',
              }}
              onFocus={e => (e.target.style.borderColor = 'var(--text)')}
              onBlur={e => (e.target.style.borderColor = 'var(--border)')}
            />
            <button
              onClick={handleSend}
              disabled={!input.trim() || sending}
              style={{
                width: 44, height: 44, flexShrink: 0,
                background: input.trim() ? 'var(--text)' : 'var(--border)',
                border: 'none', cursor: 'pointer', transition: 'background 0.15s',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                <path d="M22 2L11 13" stroke={input.trim() ? 'var(--bg)' : 'var(--text-3)'} strokeWidth="1.5" strokeLinecap="round"/>
                <path d="M22 2L15 22L11 13L2 9L22 2Z" stroke={input.trim() ? 'var(--bg)' : 'var(--text-3)'} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
          </div>
          <div style={{ marginTop: 10, fontSize: 10, color: 'var(--text-4)', textAlign: 'center', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
            Enter to send · Shift+Enter for new line · PDF attach supported
          </div>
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
