'use client';
import { useEffect, useState } from 'react';
import { apiFetch } from '../../../lib/auth-client';

const SEVERITIES = ['low','medium','high','critical'];
const SEVERITY_BADGE: Record<string,string> = { low:'badge-gray', medium:'badge-blue', high:'badge-amber', critical:'badge-red' };

export default function KeywordsPage() {
  const [keywords, setKeywords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({ keyword:'', severity:'medium', description:'' });
  const [saving, setSaving] = useState(false);

  async function load() {
    const d = await apiFetch('/api/keywords');
    setKeywords(d.data||[]);
  }
  useEffect(() => { load().finally(() => setLoading(false)); }, []);

  async function handleAdd() {
    if (!form.keyword.trim()) return;
    setSaving(true);
    try {
      await apiFetch('/api/keywords', { method:'POST', body:JSON.stringify(form) });
      setForm({ keyword:'', severity:'medium', description:'' });
      await load();
    } catch(err:any) { alert(err.message); }
    finally { setSaving(false); }
  }

  async function handleDelete(id:string) {
    await apiFetch(`/api/keywords/${id}`, { method:'DELETE' });
    await load();
  }

  async function handleToggle(kw:any) {
    await apiFetch(`/api/keywords/${kw.id}`, { method:'PATCH', body:JSON.stringify({ is_active:!kw.is_active }) });
    await load();
  }

  return (
    <div style={{ padding:'52px 56px', maxWidth:900 }}>
      <div className="animate-in">
        <span className="gold-line" />
        <h1 style={{ fontSize:44, fontFamily:'var(--font-serif)', fontWeight:300, marginBottom:6 }}>Flag Keywords</h1>
        <p style={{ fontSize:12, color:'var(--text-secondary)', letterSpacing:'0.06em', marginBottom:48, textTransform:'uppercase' }}>Words that trigger automatic escalation · Critical severity bypasses confidence threshold</p>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:1, background:'var(--border)', marginBottom:40 }}>
        {[{ level:'Low', desc:'Flag for review but may auto-send' },{ level:'Medium', desc:'Hold for firm review' },{ level:'High', desc:'Escalate immediately' },{ level:'Critical', desc:'Bypass confidence — always escalate' }].map(({ level, desc }) => (
          <div key={level} style={{ background:'var(--navy)', padding:'16px 20px' }}>
            <span className={`badge ${SEVERITY_BADGE[level.toLowerCase()]}`} style={{ marginBottom:8, display:'inline-flex' }}>{level}</span>
            <p style={{ fontSize:11, color:'var(--text-secondary)', lineHeight:1.5 }}>{desc}</p>
          </div>
        ))}
      </div>
      <div style={{ border:'1px solid var(--border)', padding:'24px 28px', marginBottom:36, background:'var(--navy)' }}>
        <h3 style={{ fontSize:20, fontFamily:'var(--font-serif)', fontWeight:400, marginBottom:20 }}>Add Keyword</h3>
        <div style={{ display:'grid', gridTemplateColumns:'1fr 140px 1fr auto', gap:12, alignItems:'flex-end' }}>
          <div>
            <label style={{ display:'block', fontSize:10, letterSpacing:'0.12em', textTransform:'uppercase', color:'var(--text-muted)', marginBottom:8 }}>Keyword</label>
            <input value={form.keyword} onChange={e => setForm({...form, keyword:e.target.value})} placeholder="e.g. lawsuit, urgent, refund" onKeyDown={e => e.key==='Enter' && handleAdd()} />
          </div>
          <div>
            <label style={{ display:'block', fontSize:10, letterSpacing:'0.12em', textTransform:'uppercase', color:'var(--text-muted)', marginBottom:8 }}>Severity</label>
            <select value={form.severity} onChange={e => setForm({...form, severity:e.target.value})}>
              {SEVERITIES.map(s => <option key={s} value={s}>{s.charAt(0).toUpperCase()+s.slice(1)}</option>)}
            </select>
          </div>
          <div>
            <label style={{ display:'block', fontSize:10, letterSpacing:'0.12em', textTransform:'uppercase', color:'var(--text-muted)', marginBottom:8 }}>Note (optional)</label>
            <input value={form.description} onChange={e => setForm({...form, description:e.target.value})} placeholder="Why this is flagged..." />
          </div>
          <button className="btn-primary" onClick={handleAdd} disabled={saving} style={{ whiteSpace:'nowrap' }}>{saving ? '...' : 'Add'}</button>
        </div>
      </div>
      {loading ? (
        <p style={{ color:'var(--text-muted)', fontSize:12, letterSpacing:'0.08em' }}>Loading...</p>
      ) : keywords.length === 0 ? (
        <div style={{ border:'1px solid var(--border)', padding:'48px 32px', textAlign:'center' }}>
          <p style={{ fontSize:20, fontFamily:'var(--font-serif)', color:'var(--text-secondary)', marginBottom:8 }}>No keywords set</p>
          <p style={{ fontSize:12, color:'var(--text-muted)', letterSpacing:'0.04em' }}>Add keywords to automatically escalate sensitive client messages</p>
        </div>
      ) : (
        <div style={{ border:'1px solid var(--border)' }} className="animate-in">
          {keywords.map((kw:any, i:number) => (
            <div key={kw.id} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'14px 24px', borderBottom: i < keywords.length-1 ? '1px solid var(--border-subtle)' : 'none', opacity: kw.is_active ? 1 : 0.45, background: kw.severity==='critical' ? 'rgba(160,90,90,0.04)' : 'transparent' }}>
              <div style={{ display:'flex', alignItems:'center', gap:16 }}>
                <span className={`badge ${SEVERITY_BADGE[kw.severity]}`}>{kw.severity}</span>
                <span style={{ fontSize:13, color:'var(--white)', fontWeight:500, letterSpacing:'0.04em' }}>{kw.keyword}</span>
                {kw.description && <span style={{ fontSize:11, color:'var(--text-muted)' }}>{kw.description}</span>}
              </div>
              <div style={{ display:'flex', gap:8 }}>
                <button className="btn-ghost" onClick={() => handleToggle(kw)} style={{ fontSize:10 }}>{kw.is_active ? 'Disable' : 'Enable'}</button>
                <button className="btn-ghost" onClick={() => handleDelete(kw.id)} style={{ fontSize:10, color:'var(--red)' }}>Remove</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
