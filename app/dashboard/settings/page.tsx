'use client';
import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/auth-client';
import { getTheme, setTheme } from '@/lib/theme';

export default function SettingsPage() {
  const [settings, setSettings] = useState<any>(null);
  const [form, setForm] = useState<any>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dark, setDark] = useState(false);
  const [highlightLowConf, setHighlightLowConf] = useState(true);

  useEffect(() => {
    setDark(getTheme() === 'dark');
    const stored = localStorage.getItem('highlight_low_confidence');
    setHighlightLowConf(stored === null ? true : stored === 'true');
  }, []);

  function handleThemeToggle() {
    const next = !dark;
    setDark(next);
    setTheme(next ? 'dark' : 'light');
  }

  function handleHighlightToggle() {
    const next = !highlightLowConf;
    setHighlightLowConf(next);
    localStorage.setItem('highlight_low_confidence', String(next));
  }

  useEffect(() => {
    apiFetch('/api/settings').then(d => {
      setSettings(d.data);
      setForm({
        name: d.data.name,
        confidence_threshold: d.data.confidence_threshold,
        approval_mode: d.data.approval_mode,
        approval_window_secs: d.data.approval_window_secs,
        auto_send_enabled: d.data.auto_send_enabled,
        avg_manual_response_mins: d.data.avg_manual_response_mins,
        greeting_message: d.data.greeting_message ?? '',
      });
    }).finally(() => setLoading(false));
  }, []);

  async function handleSave() {
    setSaving(true); setSaved(false);
    try {
      await apiFetch('/api/settings', { method:'PATCH', body: JSON.stringify(form) });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch(err:any) { alert(err.message); }
    finally { setSaving(false); }
  }

  function Section({ title, children }: any) {
    return (
      <div style={{ marginBottom:48 }}>
        <div style={{ borderBottom:'1px solid var(--border)', paddingBottom:12, marginBottom:28 }}>
          <h2 style={{ fontSize:22, fontFamily:'var(--font-serif)', fontWeight:400 }}>{title}</h2>
        </div>
        {children}
      </div>
    );
  }

  function Field({ label, hint, children }: any) {
    return (
      <div style={{ display:'grid', gridTemplateColumns:'280px 1fr', gap:32, alignItems:'flex-start', marginBottom:24 }}>
        <div>
          <p style={{ fontSize:12, color:'var(--text-primary)', fontWeight:500, letterSpacing:'0.02em', marginBottom:4 }}>{label}</p>
          {hint && <p style={{ fontSize:11, color:'var(--text-muted)', lineHeight:1.5 }}>{hint}</p>}
        </div>
        <div style={{ maxWidth:340 }}>{children}</div>
      </div>
    );
  }

  function Toggle({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
    return (
      <div style={{ display:'flex', alignItems:'center', gap:12 }}>
        <div
          onClick={onToggle}
          style={{
            width:44, height:24, background: on ? 'var(--gold)' : 'var(--border)',
            position:'relative', cursor:'pointer', transition:'background 0.2s',
          }}
        >
          <div style={{
            position:'absolute', top:3, left: on ? 23 : 3,
            width:18, height:18, background:'white', transition:'left 0.2s',
          }} />
        </div>
        <span style={{ fontSize:12, color:'var(--text-secondary)' }}>{label}</span>
      </div>
    );
  }

  if (loading) return <div style={{ padding:52 }}><p style={{ color:'var(--text-muted)', fontSize:12, letterSpacing:'0.08em' }}>Loading...</p></div>;

  return (
    <div style={{ padding:'52px 56px', maxWidth:900 }}>
      <div className="animate-in">
        <span className="gold-line" />
        <h1 style={{ fontSize:44, fontFamily:'var(--font-serif)', fontWeight:300, marginBottom:6 }}>Settings</h1>
        <p style={{ fontSize:12, color:'var(--text-secondary)', letterSpacing:'0.06em', marginBottom:52, textTransform:'uppercase' }}>
          Firm configuration · AI behaviour & automation
        </p>
      </div>

      <Section title="Firm Details">
        <Field label="Firm Name" hint="Displayed in the dashboard and used in AI context">
          <input value={form.name || ''} onChange={e => setForm({...form, name:e.target.value})} />
        </Field>
        <Field label="Leo Opening Message" hint="Sent automatically when a client starts a new conversation. Leave blank to use the default.">
          <textarea
            value={form.greeting_message || ''}
            onChange={e => setForm({...form, greeting_message: e.target.value})}
            placeholder={`Hi! I'm Leo, the AI assistant for ${form.name || 'your firm'}. How can I help you with your tax or accounting questions today?`}
            rows={3}
            style={{ width:'100%', resize:'vertical' }}
          />
        </Field>
      </Section>

      <Section title="AI Confidence">
        <Field
          label="Confidence Threshold"
          hint="Messages below this score are held for review before the client sees them"
        >
          <div>
            <input type="range" min="0" max="1" step="0.05"
              value={form.confidence_threshold ?? 0.7}
              onChange={e => setForm({...form, confidence_threshold:parseFloat(e.target.value)})}
              style={{ width:'100%', marginBottom:8, accentColor:'var(--gold)', cursor:'pointer', background:'transparent', border:'none', padding:0 }}
            />
            <div style={{ display:'flex', justifyContent:'space-between', fontSize:10, color:'var(--text-muted)', letterSpacing:'0.06em' }}>
              <span>0.00 — Always hold</span>
              <span style={{ color:'var(--gold)', fontWeight:600 }}>{(form.confidence_threshold ?? 0.7).toFixed(2)}</span>
              <span>1.00 — Never hold</span>
            </div>
          </div>
        </Field>

        <Field
          label="Highlight low confidence"
          hint="Show a red border and badge on messages below the threshold in conversation view"
        >
          <Toggle
            on={highlightLowConf}
            onToggle={handleHighlightToggle}
            label={highlightLowConf ? 'On — Low confidence messages are highlighted' : 'Off — Messages shown without highlight'}
          />
        </Field>
      </Section>

      <Section title="AI Automation">
        <Field label="Auto Send" hint="When enabled, high-confidence responses are sent immediately without firm review">
          <Toggle
            on={form.auto_send_enabled}
            onToggle={() => setForm({...form, auto_send_enabled:!form.auto_send_enabled})}
            label={form.auto_send_enabled ? 'Enabled — AI sends automatically' : 'Disabled — All messages require approval'}
          />
        </Field>
      </Section>

      <Section title="Approval Mode">
        <Field label="Approval Mode" hint="Hold AI responses for a set window before auto-sending, giving you time to review">
          <Toggle
            on={form.approval_mode}
            onToggle={() => setForm({...form, approval_mode:!form.approval_mode})}
            label={form.approval_mode ? 'On — Messages held for review window' : 'Off — Approved messages send immediately'}
          />
        </Field>

        {form.approval_mode && (
          <Field label="Approval Window" hint={`${form.approval_window_secs} seconds — Time to review before auto-send`}>
            <input type="range" min="10" max="300" step="10"
              value={form.approval_window_secs}
              onChange={e => setForm({...form, approval_window_secs:parseInt(e.target.value)})}
              style={{ width:'100%', marginBottom:8, accentColor:'var(--gold)', cursor:'pointer', background:'transparent', border:'none', padding:0 }}
            />
            <div style={{ display:'flex', justifyContent:'space-between', fontSize:10, color:'var(--text-muted)', letterSpacing:'0.06em' }}>
              <span>10s</span>
              <span style={{ color:'var(--gold)', fontWeight:600 }}>{form.approval_window_secs}s</span>
              <span>300s</span>
            </div>
          </Field>
        )}
      </Section>

      <Section title="Metrics">
        <Field label="Avg Manual Response Time" hint="Used to calculate estimated time saved. Set this to your typical minutes per manual reply.">
          <div style={{ display:'flex', alignItems:'center', gap:12 }}>
            <input type="number" min="1" max="60" value={form.avg_manual_response_mins}
              onChange={e => setForm({...form, avg_manual_response_mins:parseInt(e.target.value)})}
              style={{ maxWidth:80 }}
            />
            <span style={{ fontSize:12, color:'var(--text-secondary)', letterSpacing:'0.04em' }}>minutes</span>
          </div>
        </Field>
      </Section>

      <Section title="Appearance">
        <Field label="Dark Mode" hint="Switch between light and dark interface. Saved in your browser.">
          <div style={{ display:'flex', alignItems:'center', gap:12 }}>
            <div
              onClick={handleThemeToggle}
              style={{
                width:44, height:24,
                background: dark ? 'var(--green)' : 'var(--border)',
                borderRadius:12, position:'relative', cursor:'pointer',
                transition:'background 0.2s',
              }}
            >
              <div style={{
                position:'absolute', top:3, left: dark ? 23 : 3,
                width:18, height:18, background:'white', borderRadius:'50%',
                transition:'left 0.2s',
                boxShadow:'0 1px 3px rgba(0,0,0,0.2)',
              }} />
            </div>
            <span style={{ fontSize:12, color:'var(--text-2)' }}>
              {dark ? '🌙 Dark mode on' : '☀️ Light mode'}
            </span>
          </div>
        </Field>
      </Section>

      <div style={{ display:'flex', alignItems:'center', gap:16 }}>
        <button className="btn-primary" onClick={handleSave} disabled={saving}>
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
        {saved && (
          <span style={{ fontSize:11, color:'var(--green)', letterSpacing:'0.08em', textTransform:'uppercase' }}>
            ✓ Saved
          </span>
        )}
      </div>
    </div>
  );
}
