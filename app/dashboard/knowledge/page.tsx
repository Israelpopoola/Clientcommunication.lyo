'use client';
import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '@/lib/auth-client';

type Tab = 'qa' | 'docs' | 'irs';

export default function KnowledgePage() {
  const [activeTab, setActiveTab] = useState<Tab>('qa');

  // ── Q&A state ──────────────────────────────────────────
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ question: '', answer: '', category: '' });
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);

  // ── Firm Documents state ───────────────────────────────
  const [firmDocs, setFirmDocs] = useState<any[]>([]);
  const [firmDocsLoading, setFirmDocsLoading] = useState(true);
  const [firmDocUploading, setFirmDocUploading] = useState(false);
  const [firmDocError, setFirmDocError] = useState('');
  const firmDocFileRef = useRef<HTMLInputElement>(null);

  // ── IRS state ──────────────────────────────────────────
  const [irsLoading, setIrsLoading] = useState(true);
  const [irsPubs, setIrsPubs] = useState<any[]>([]);
  const [irsLabel, setIrsLabel] = useState('');
  const [irsUrl, setIrsUrl] = useState('');
  const [irsUploading, setIrsUploading] = useState(false);
  const [irsError, setIrsError] = useState('');
  const [irsSuccess, setIrsSuccess] = useState('');
  const irsFileRef = useRef<HTMLInputElement>(null);
  // Edit state
  const [irsEditLabel, setIrsEditLabel] = useState<string | null>(null); // which pub is being edited
  const [irsEditNewLabel, setIrsEditNewLabel] = useState('');
  const [irsEditUrl, setIrsEditUrl] = useState('');
  const [irsEditSaving, setIrsEditSaving] = useState(false);

  // ── Q&A loaders ────────────────────────────────────────
  async function load() {
    const q = search ? `?search=${encodeURIComponent(search)}` : '';
    const d = await apiFetch(`/api/qa${q}`);
    setItems(d.data?.items || []);
  }
  useEffect(() => { load().finally(() => setLoading(false)); }, [search]);

  async function handleSave() {
    if (!form.question.trim() || !form.answer.trim()) return;
    setSaving(true);
    try {
      if (editId) { await apiFetch(`/api/qa/${editId}`, { method: 'PATCH', body: JSON.stringify(form) }); }
      else { await apiFetch('/api/qa', { method: 'POST', body: JSON.stringify(form) }); }
      setForm({ question: '', answer: '', category: '' });
      setShowForm(false); setEditId(null);
      await load();
    } catch (err: any) { alert(err.message); }
    finally { setSaving(false); }
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this Q&A entry?')) return;
    await apiFetch(`/api/qa/${id}`, { method: 'DELETE' });
    await load();
  }

  async function handleToggle(item: any) {
    await apiFetch(`/api/qa/${item.id}`, { method: 'PATCH', body: JSON.stringify({ is_active: !item.is_active }) });
    await load();
  }

  function startEdit(item: any) {
    setForm({ question: item.question, answer: item.answer, category: item.category || '' });
    setEditId(item.id); setShowForm(true);
  }

  // ── Firm Documents loaders ─────────────────────────────
  async function loadFirmDocs() {
    try {
      const res = await apiFetch('/api/documents');
      setFirmDocs(res.data || []);
    } catch { /* silent */ }
    finally { setFirmDocsLoading(false); }
  }
  useEffect(() => { loadFirmDocs(); }, []);

  async function handleFirmDocUpload(file: File) {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (!['pdf', 'docx', 'txt'].includes(ext)) {
      setFirmDocError('Only PDF, DOCX, and TXT files are supported');
      return;
    }
    if (file.size > 20 * 1024 * 1024) { setFirmDocError('File too large — max 20 MB'); return; }
    setFirmDocError('');
    setFirmDocUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('name', file.name);
      const res = await fetch('/api/documents', { method: 'POST', credentials: 'include', body: fd });
      const json = await res.json();
      if (!json.success) throw new Error(json.error);
      if (firmDocFileRef.current) firmDocFileRef.current.value = '';
      await loadFirmDocs();
    } catch (e: any) {
      setFirmDocError(e.message || 'Upload failed');
    } finally {
      setFirmDocUploading(false);
    }
  }

  async function handleFirmDocDelete(id: string) {
    if (!confirm('Delete this document? Leo will no longer be able to reference it.')) return;
    try {
      await fetch(`/api/documents/${id}`, { method: 'DELETE', credentials: 'include' });
      await loadFirmDocs();
    } catch { /* silent */ }
  }

  function formatBytes(b: number) {
    if (!b) return '—';
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
    return `${(b / 1024 / 1024).toFixed(1)} MB`;
  }

  // ── IRS loaders ────────────────────────────────────────
  async function handleIrsDelete(source_label: string) {
    if (!confirm(`Remove "${source_label}"? Leo will no longer cite this publication.`)) return;
    try {
      await apiFetch('/api/irs', { method: 'DELETE', body: JSON.stringify({ source_label }) });
      await loadIrs();
    } catch { /* silent */ }
  }

  function startIrsEdit(pub: any) {
    setIrsEditLabel(pub.source_label);
    setIrsEditNewLabel(pub.source_label);
    setIrsEditUrl(pub.source_url ?? '');
  }

  function cancelIrsEdit() {
    setIrsEditLabel(null);
    setIrsEditNewLabel('');
    setIrsEditUrl('');
  }

  async function saveIrsEdit(originalLabel: string) {
    if (!irsEditNewLabel.trim()) return;
    setIrsEditSaving(true);
    try {
      await apiFetch('/api/irs', {
        method: 'PATCH',
        body: JSON.stringify({
          source_label: originalLabel,
          new_label: irsEditNewLabel.trim(),
          url: irsEditUrl.trim() || null,
        }),
      });
      cancelIrsEdit();
      await loadIrs();
    } catch { /* silent */ }
    finally { setIrsEditSaving(false); }
  }

  async function loadIrs() {
    try {
      const res = await apiFetch('/api/irs');
      setIrsPubs(res.data || []);
    } catch { /* silent */ }
    finally { setIrsLoading(false); }
  }
  useEffect(() => { loadIrs(); }, []);

  async function handleIrsUpload(file: File) {
    if (!irsLabel.trim()) { setIrsError('Enter a label before uploading (e.g. "IRS Publication 17")'); return; }
    const isHtml = file.type === 'text/html' || file.name.endsWith('.html') || file.name.endsWith('.htm');
    if (!isHtml) { setIrsError('Upload the HTML file — open the publication in your browser, then File → Save As → "Webpage, HTML Only"'); return; }
    if (file.size > 50 * 1024 * 1024) { setIrsError('File too large — max 50 MB'); return; }

    setIrsError('');
    setIrsSuccess('');
    setIrsUploading(true);

    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('label', irsLabel.trim());
      if (irsUrl.trim()) formData.append('url', irsUrl.trim());

      const res = await fetch('/api/irs', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      });
      const json = await res.json();

      if (!json.success) throw new Error(json.error || 'Upload failed');

      setIrsSuccess(`✓ "${json.data.label}" ingested — ${json.data.chunk_count} chunks embedded. Leo will now cite it.`);
      setIrsLabel('');
      setIrsUrl('');
      if (irsFileRef.current) irsFileRef.current.value = '';
      await loadIrs();
    } catch (e: any) {
      setIrsError(e.message || 'Upload failed');
    } finally {
      setIrsUploading(false);
    }
  }

  // ── Tab config ─────────────────────────────────────────
  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'qa',   label: 'Q&A',              count: items.length },
    { id: 'docs', label: 'Firm Documents',   count: firmDocs.length },
    { id: 'irs',  label: 'IRS Publications', count: irsPubs.length },
  ];

  return (
    <div style={{ padding: '48px 56px', maxWidth: 1000, fontFamily: "'Inter', sans-serif" }}>

      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <h1 style={{
          fontFamily: "'Newsreader', serif",
          fontStyle: 'italic',
          fontSize: 32,
          fontWeight: 400,
          color: 'var(--text)',
          marginBottom: 6,
          letterSpacing: '-0.01em',
        }}>Knowledge Base</h1>
        <p style={{ fontSize: 12, color: 'var(--text-3)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
          Leo draws from all three sources when answering client questions
        </p>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--border)', marginBottom: 36, gap: 0 }}>
        {tabs.map(tab => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              style={{
                background: 'none',
                border: 'none',
                borderBottom: active ? '2px solid var(--text)' : '2px solid transparent',
                padding: '10px 20px',
                marginBottom: -1,
                cursor: 'pointer',
                fontSize: 13,
                fontFamily: "'Inter', sans-serif",
                fontWeight: active ? 500 : 400,
                color: active ? 'var(--text)' : 'var(--text-3)',
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                transition: 'color 0.15s, border-color 0.15s',
                letterSpacing: '0.01em',
              }}
            >
              {tab.label}
              {tab.count !== undefined && tab.count > 0 && (
                <span style={{
                  fontSize: 10,
                  fontWeight: 600,
                  padding: '1px 6px',
                  background: active ? 'var(--bg-active)' : 'var(--bg-hover)',
                  color: active ? 'var(--text-2)' : 'var(--text-3)',
                  borderRadius: 10,
                }}>
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ── Q&A Tab ──────────────────────────────────────── */}
      {activeTab === 'qa' && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, gap: 16 }}>
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Search questions and answers…"
              style={{
                flex: 1,
                padding: '10px 14px',
                fontSize: 13,
                color: 'var(--text)',
                background: 'var(--bg-white)',
                border: '1px solid var(--border)',
                outline: 'none',
                fontFamily: "'Inter', sans-serif",
              }}
            />
            <button
              onClick={() => { setShowForm(true); setEditId(null); setForm({ question: '', answer: '', category: '' }); }}
              style={{
                padding: '10px 18px',
                background: 'var(--text)',
                color: 'var(--bg)',
                border: 'none',
                fontSize: 11,
                fontFamily: "'Inter', sans-serif",
                fontWeight: 500,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                cursor: 'pointer',
                whiteSpace: 'nowrap',
              }}
            >
              + Add Entry
            </button>
          </div>

          {showForm && (
            <div style={{ border: '1px solid var(--border)', background: 'var(--bg-white)', padding: '24px 28px', marginBottom: 24 }}>
              <h3 style={{
                fontFamily: "'Newsreader', serif",
                fontStyle: 'italic',
                fontSize: 20,
                fontWeight: 400,
                color: 'var(--text)',
                marginBottom: 20,
              }}>
                {editId ? 'Edit Entry' : 'New Q&A Entry'}
              </h3>
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 6 }}>Question</label>
                <input
                  value={form.question}
                  onChange={e => setForm({ ...form, question: e.target.value })}
                  placeholder="What the client might ask…"
                  style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', fontSize: 13, color: 'var(--text)', background: 'var(--bg)', border: '1px solid var(--border)', outline: 'none', fontFamily: "'Inter', sans-serif" }}
                />
              </div>
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 6 }}>Answer</label>
                <textarea
                  value={form.answer}
                  onChange={e => setForm({ ...form, answer: e.target.value })}
                  rows={4}
                  placeholder="The approved response to send…"
                  style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', fontSize: 13, color: 'var(--text)', background: 'var(--bg)', border: '1px solid var(--border)', outline: 'none', fontFamily: "'Inter', sans-serif", resize: 'vertical' }}
                />
              </div>
              <div style={{ marginBottom: 20 }}>
                <label style={{ display: 'block', fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 6 }}>Category (optional)</label>
                <input
                  value={form.category}
                  onChange={e => setForm({ ...form, category: e.target.value })}
                  placeholder="e.g. Billing, Office Hours, Services"
                  style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', fontSize: 13, color: 'var(--text)', background: 'var(--bg)', border: '1px solid var(--border)', outline: 'none', fontFamily: "'Inter', sans-serif" }}
                />
              </div>
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  style={{ padding: '10px 18px', background: 'var(--text)', color: 'var(--bg)', border: 'none', fontSize: 11, fontFamily: "'Inter', sans-serif", fontWeight: 500, letterSpacing: '0.1em', textTransform: 'uppercase', cursor: saving ? 'default' : 'pointer', opacity: saving ? 0.5 : 1 }}
                >
                  {saving ? 'Saving…' : 'Save Entry'}
                </button>
                <button
                  onClick={() => { setShowForm(false); setEditId(null); }}
                  style={{ padding: '10px 18px', background: 'none', color: 'var(--text-2)', border: '1px solid var(--border)', fontSize: 11, fontFamily: "'Inter', sans-serif", letterSpacing: '0.1em', textTransform: 'uppercase', cursor: 'pointer' }}
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {loading ? (
            <p style={{ color: 'var(--text-3)', fontSize: 12, letterSpacing: '0.06em' }}>Loading…</p>
          ) : items.length === 0 ? (
            <div style={{ border: '1px solid var(--border)', padding: '56px 32px', textAlign: 'center', background: 'var(--bg-white)' }}>
              <p style={{ fontFamily: "'Newsreader', serif", fontStyle: 'italic', fontSize: 20, color: 'var(--text-2)', marginBottom: 6 }}>No entries yet</p>
              <p style={{ fontSize: 12, color: 'var(--text-3)' }}>Add Q&A entries to improve Leo's confidence and accuracy</p>
            </div>
          ) : (
            <div style={{ border: '1px solid var(--border)', overflow: 'hidden', background: 'var(--bg-white)' }}>
              {items.map((item: any, i: number) => (
                <div
                  key={item.id}
                  style={{
                    padding: '18px 24px',
                    borderBottom: i < items.length - 1 ? '1px solid var(--bg-hover)' : 'none',
                    opacity: item.is_active ? 1 : 0.45,
                    background: 'var(--bg-white)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 20 }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {item.category && (
                        <span style={{ fontSize: 10, color: 'var(--text-3)', letterSpacing: '0.1em', textTransform: 'uppercase', display: 'block', marginBottom: 4 }}>
                          {item.category}
                        </span>
                      )}
                      <p style={{ fontSize: 13, fontWeight: 500, color: 'var(--text)', marginBottom: 6 }}>Q: {item.question}</p>
                      <p style={{ fontSize: 12, color: 'var(--text-2)', lineHeight: 1.6 }}>A: {item.answer}</p>
                      <p style={{ fontSize: 10, color: 'var(--text-3)', letterSpacing: '0.04em', marginTop: 8 }}>Used {item.use_count} times</p>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                      <button
                        onClick={() => handleToggle(item)}
                        style={{ background: 'none', border: '1px solid var(--border)', padding: '4px 10px', fontSize: 10, color: 'var(--text-2)', cursor: 'pointer', fontFamily: "'Inter', sans-serif", letterSpacing: '0.04em' }}
                      >
                        {item.is_active ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        onClick={() => startEdit(item)}
                        style={{ background: 'none', border: '1px solid var(--border)', padding: '4px 10px', fontSize: 10, color: 'var(--text-2)', cursor: 'pointer', fontFamily: "'Inter', sans-serif", letterSpacing: '0.04em' }}
                      >
                        Edit
                      </button>
                      <button
                        onClick={() => handleDelete(item.id)}
                        style={{ background: 'none', border: '1px solid var(--border)', padding: '4px 10px', fontSize: 10, color: '#9f403d', cursor: 'pointer', fontFamily: "'Inter', sans-serif", letterSpacing: '0.04em' }}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── Firm Documents Tab ───────────────────────────── */}
      {activeTab === 'docs' && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 }}>
            <p style={{ fontSize: 12, color: 'var(--text-3)', letterSpacing: '0.04em' }}>
              PDF, DOCX, and TXT files · Leo reads these when answering firm-specific questions
            </p>
            <button
              onClick={() => { setFirmDocError(''); firmDocFileRef.current?.click(); }}
              disabled={firmDocUploading}
              style={{
                padding: '10px 18px',
                background: 'var(--text)',
                color: 'var(--bg)',
                border: 'none',
                fontSize: 11,
                fontFamily: "'Inter', sans-serif",
                fontWeight: 500,
                letterSpacing: '0.1em',
                textTransform: 'uppercase',
                cursor: firmDocUploading ? 'default' : 'pointer',
                opacity: firmDocUploading ? 0.5 : 1,
                whiteSpace: 'nowrap',
              }}
            >
              {firmDocUploading ? 'Uploading…' : '+ Upload Document'}
            </button>
          </div>

          <input
            ref={firmDocFileRef}
            type="file"
            accept=".pdf,.docx,.txt"
            style={{ display: 'none' }}
            onChange={e => { const f = e.target.files?.[0]; if (f) handleFirmDocUpload(f); }}
          />

          {firmDocError && (
            <div style={{ marginBottom: 16, fontSize: 12, color: '#9f403d', background: 'rgba(159,64,61,0.06)', border: '1px solid rgba(159,64,61,0.2)', padding: '8px 14px' }}>
              {firmDocError}
            </div>
          )}

          {firmDocsLoading ? (
            <p style={{ color: 'var(--text-3)', fontSize: 12 }}>Loading…</p>
          ) : firmDocs.length === 0 ? (
            <div style={{ border: '1px solid var(--border)', padding: '56px 32px', textAlign: 'center', background: 'var(--bg-white)' }}>
              <p style={{ fontFamily: "'Newsreader', serif", fontStyle: 'italic', fontSize: 20, color: 'var(--text-2)', marginBottom: 6 }}>No documents uploaded</p>
              <p style={{ fontSize: 12, color: 'var(--text-3)' }}>Upload firm documents to improve Leo's accuracy on firm-specific topics</p>
            </div>
          ) : (
            <div style={{ border: '1px solid var(--border)', overflow: 'hidden', background: 'var(--bg-white)' }}>
              {/* Header row */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 60px 80px 70px 120px 48px', padding: '10px 20px', background: 'var(--bg-hover)', borderBottom: '1px solid var(--border)' }}>
                {['Document', 'Type', 'Size', 'Chunks', 'Uploaded', ''].map(h => (
                  <span key={h} style={{ fontSize: 10, color: 'var(--text-3)', letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 500 }}>{h}</span>
                ))}
              </div>
              {firmDocs.map((doc: any, i: number) => (
                <div
                  key={doc.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 60px 80px 70px 120px 48px',
                    padding: '14px 20px',
                    alignItems: 'center',
                    borderBottom: i < firmDocs.length - 1 ? '1px solid var(--bg-hover)' : 'none',
                    opacity: doc.is_active ? 1 : 0.45,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <div style={{ width: 28, height: 28, border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <span style={{ fontSize: 8, color: 'var(--text-2)', fontWeight: 700, letterSpacing: '0.03em' }}>{(doc.file_type || 'DOC').toUpperCase()}</span>
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--text)', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.name}</span>
                  </div>
                  <span style={{ fontSize: 11, color: 'var(--text-2)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>{doc.file_type}</span>
                  <span style={{ fontSize: 11, color: 'var(--text-2)' }}>{formatBytes(doc.file_size_bytes)}</span>
                  <span style={{ fontSize: 11, color: 'var(--text-2)' }}>{doc.chunk_count ?? 0}</span>
                  <span style={{ fontSize: 11, color: 'var(--text-3)' }}>{new Date(doc.created_at).toLocaleDateString()}</span>
                  <button
                    onClick={() => handleFirmDocDelete(doc.id)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '4px 6px', fontSize: 11, color: '#9f403d', fontFamily: "'Inter', sans-serif", letterSpacing: '0.04em' }}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── IRS Publications Tab ─────────────────────────── */}
      {activeTab === 'irs' && (
        <div>
          <p style={{ fontSize: 12, color: 'var(--text-3)', letterSpacing: '0.04em', marginBottom: 24 }}>
            Upload IRS HTML files · Leo will cite the source in every answer drawn from them
          </p>

          {/* Upload form */}
          <div style={{ border: '1px solid var(--border)', background: 'var(--bg-white)', padding: '20px 24px', marginBottom: 28 }}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
              <div style={{ flex: 2, minWidth: 200 }}>
                <label style={{ display: 'block', fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 6 }}>
                  Publication Label
                </label>
                <input
                  value={irsLabel}
                  onChange={e => setIrsLabel(e.target.value)}
                  placeholder='e.g. "IRS Publication 17" or "IRS Publication 535"'
                  style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', fontSize: 13, color: 'var(--text)', background: 'var(--bg)', border: '1px solid var(--border)', outline: 'none', fontFamily: "'Inter', sans-serif" }}
                />
              </div>
              <div style={{ flex: 2, minWidth: 180 }}>
                <label style={{ display: 'block', fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 6 }}>
                  Link URL <span style={{ opacity: 0.5, textTransform: 'none', letterSpacing: 0 }}>(optional)</span>
                </label>
                <input
                  value={irsUrl}
                  onChange={e => setIrsUrl(e.target.value)}
                  placeholder='https://irs.gov/publications/p17'
                  style={{ width: '100%', boxSizing: 'border-box', padding: '10px 12px', fontSize: 13, color: 'var(--text)', background: 'var(--bg)', border: '1px solid var(--border)', outline: 'none', fontFamily: "'Inter', sans-serif" }}
                />
              </div>
              <input
                ref={irsFileRef}
                type="file"
                accept=".html,.htm,text/html"
                style={{ display: 'none' }}
                onChange={e => { const file = e.target.files?.[0]; if (file) handleIrsUpload(file); }}
              />
              <button
                onClick={() => {
                  if (!irsLabel.trim()) { setIrsError('Enter a label first'); return; }
                  setIrsError(''); irsFileRef.current?.click();
                }}
                disabled={irsUploading}
                style={{
                  padding: '10px 18px',
                  background: 'var(--text)',
                  color: 'var(--bg)',
                  border: 'none',
                  fontSize: 11,
                  fontFamily: "'Inter', sans-serif",
                  fontWeight: 500,
                  letterSpacing: '0.1em',
                  textTransform: 'uppercase',
                  cursor: irsUploading ? 'default' : 'pointer',
                  opacity: irsUploading ? 0.5 : 1,
                  whiteSpace: 'nowrap',
                }}
              >
                {irsUploading ? 'Ingesting…' : 'Upload HTML'}
              </button>
            </div>

            {irsUploading && (
              <p style={{ marginTop: 12, fontSize: 12, color: 'var(--text-3)' }}>
                Extracting text and generating embeddings — this may take a minute for large publications…
              </p>
            )}
            {irsError && (
              <div style={{ marginTop: 10, fontSize: 12, color: '#9f403d', background: 'rgba(159,64,61,0.06)', border: '1px solid rgba(159,64,61,0.2)', padding: '8px 14px' }}>
                {irsError}
              </div>
            )}
            {irsSuccess && (
              <div style={{ marginTop: 10, fontSize: 12, color: '#2d6a2d', background: 'rgba(45,106,45,0.06)', border: '1px solid rgba(45,106,45,0.2)', padding: '8px 14px' }}>
                {irsSuccess}
              </div>
            )}
          </div>

          {irsLoading ? (
            <p style={{ color: 'var(--text-3)', fontSize: 12 }}>Loading…</p>
          ) : irsPubs.length === 0 ? (
            <div style={{ border: '1px solid var(--border)', padding: '56px 32px', textAlign: 'center', background: 'var(--bg-white)' }}>
              <p style={{ fontFamily: "'Newsreader', serif", fontStyle: 'italic', fontSize: 20, color: 'var(--text-2)', marginBottom: 6 }}>No publications ingested yet</p>
              <p style={{ fontSize: 12, color: 'var(--text-3)' }}>Upload an IRS HTML publication above to get started</p>
            </div>
          ) : (
            <div style={{ border: '1px solid var(--border)', overflow: 'hidden', background: 'var(--bg-white)' }}>
              {/* Header row */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 120px 140px 48px', padding: '10px 20px', background: 'var(--bg-hover)', borderBottom: '1px solid var(--border)' }}>
                {['Publication', 'Chunks', 'Ingested', ''].map(h => (
                  <span key={h} style={{ fontSize: 10, color: 'var(--text-3)', letterSpacing: '0.1em', textTransform: 'uppercase', fontWeight: 500 }}>{h}</span>
                ))}
              </div>
              {irsPubs.map((pub: any, i: number) => (
                <div key={pub.source_label} style={{ borderBottom: i < irsPubs.length - 1 ? '1px solid var(--bg-hover)' : 'none' }}>
                  {/* Normal row */}
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 120px 140px 48px',
                      padding: '14px 20px',
                      alignItems: 'center',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ width: 28, height: 28, border: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                        <span style={{ fontSize: 8, color: 'var(--text-2)', fontWeight: 700, letterSpacing: '0.04em' }}>IRS</span>
                      </div>
                      <div style={{ minWidth: 0 }}>
                        {pub.source_url ? (
                          <a
                            href={pub.source_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: 13, color: 'var(--text)', fontWeight: 500, textDecoration: 'underline', textUnderlineOffset: 3 }}
                          >
                            {pub.source_label}
                          </a>
                        ) : (
                          <span style={{ fontSize: 13, color: 'var(--text)', fontWeight: 500 }}>{pub.source_label}</span>
                        )}
                      </div>
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--text-2)' }}>{pub.chunk_count.toLocaleString()} chunks</span>
                    <span style={{ fontSize: 11, color: 'var(--text-3)' }}>{new Date(pub.ingested_at).toLocaleDateString()}</span>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <button
                        onClick={() => irsEditLabel === pub.source_label ? cancelIrsEdit() : startIrsEdit(pub)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 0', fontSize: 11, color: 'var(--text-2)', fontFamily: "'Inter', sans-serif", letterSpacing: '0.04em', textAlign: 'left' }}
                      >
                        {irsEditLabel === pub.source_label ? 'Cancel' : 'Edit'}
                      </button>
                      <button
                        onClick={() => handleIrsDelete(pub.source_label)}
                        style={{ background: 'none', border: 'none', cursor: 'pointer', padding: '2px 0', fontSize: 11, color: '#9f403d', fontFamily: "'Inter', sans-serif", letterSpacing: '0.04em', textAlign: 'left' }}
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  {/* Inline edit form */}
                  {irsEditLabel === pub.source_label && (
                    <div style={{ padding: '12px 20px 16px', background: 'var(--bg-hover)', borderTop: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                        <div style={{ flex: 2, minWidth: 160 }}>
                          <label style={{ display: 'block', fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 5 }}>Label</label>
                          <input
                            value={irsEditNewLabel}
                            onChange={e => setIrsEditNewLabel(e.target.value)}
                            style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: 12, color: 'var(--text)', background: 'var(--bg-white)', border: '1px solid var(--border)', outline: 'none', fontFamily: "'Inter', sans-serif" }}
                          />
                        </div>
                        <div style={{ flex: 2, minWidth: 160 }}>
                          <label style={{ display: 'block', fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--text-3)', marginBottom: 5 }}>
                            Link URL <span style={{ opacity: 0.5, textTransform: 'none', letterSpacing: 0 }}>(optional)</span>
                          </label>
                          <input
                            value={irsEditUrl}
                            onChange={e => setIrsEditUrl(e.target.value)}
                            placeholder='https://irs.gov/publications/p17'
                            style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: 12, color: 'var(--text)', background: 'var(--bg-white)', border: '1px solid var(--border)', outline: 'none', fontFamily: "'Inter', sans-serif" }}
                          />
                        </div>
                        <button
                          onClick={() => saveIrsEdit(pub.source_label)}
                          disabled={irsEditSaving || !irsEditNewLabel.trim()}
                          style={{ padding: '8px 16px', background: 'var(--text)', color: 'var(--bg)', border: 'none', fontSize: 11, fontFamily: "'Inter', sans-serif", fontWeight: 500, letterSpacing: '0.1em', textTransform: 'uppercase', cursor: irsEditSaving ? 'default' : 'pointer', opacity: irsEditSaving ? 0.5 : 1, whiteSpace: 'nowrap' }}
                        >
                          {irsEditSaving ? 'Saving…' : 'Save'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
