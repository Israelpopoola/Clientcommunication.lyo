'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { apiFetch } from '@/lib/auth-client';

// ── Micro chart components ───────────────────────────────────

function RingChart({ pct, size = 64, stroke = 5 }: { pct: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const filled = circ * Math.min(Math.max(pct, 0), 1);
  return (
    <svg width={size} height={size} style={{ transform: 'rotate(-90deg)' }}>
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="#e8e8e3" strokeWidth={stroke} />
      <circle cx={size/2} cy={size/2} r={r} fill="none" stroke="#1A1A1A" strokeWidth={stroke}
        strokeDasharray={`${filled} ${circ - filled}`} strokeLinecap="round" />
    </svg>
  );
}

function BarSpark({ value, max }: { value: number; max: number }) {
  const bars = 8;
  const pct = max > 0 ? Math.min(value / max, 1) : 0;
  const heights = Array.from({ length: bars }, (_, i) => {
    const t = i / (bars - 1);
    return 0.12 + Math.pow(t, 1.8) * pct * 0.88;
  });
  const bw = 6, gap = 3, totalW = bars * bw + (bars - 1) * gap, totalH = 40;
  return (
    <svg width={totalW} height={totalH}>
      {heights.map((h, i) => (
        <rect key={i} x={i * (bw + gap)} y={totalH - h * totalH} width={bw} height={h * totalH} rx={1}
          fill={i === bars - 1 ? 'var(--text)' : `rgba(26,26,26,${0.1 + h * 0.3})`} />
      ))}
    </svg>
  );
}

function SparkLine({ pts, w = 80, h = 36 }: { pts: number[]; w?: number; h?: number }) {
  if (pts.length < 2) return <svg width={w} height={h} />;
  const max = Math.max(...pts, 1);
  const xs = pts.map((_, i) => (i / (pts.length - 1)) * w);
  const ys = pts.map(v => h - (v / max) * (h - 4) - 2);
  const d = xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x},${ys[i]}`).join(' ');
  const area = `${d} L${w},${h} L0,${h} Z`;
  return (
    <svg width={w} height={h}>
      <defs>
        <linearGradient id="slg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1A1A1A" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#1A1A1A" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#slg)" />
      <path d={d} stroke="#1A1A1A" strokeWidth="1.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MetricCard({ label, value, sub, chart }: {
  label: string; value: string | number; sub?: string; chart: React.ReactNode;
}) {
  return (
    <div style={{ background: 'var(--bg-white)', border: '1px solid var(--border)', padding: '24px 26px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <p style={{
            fontFamily: "'Newsreader', serif",
            fontStyle: 'italic',
            fontSize: 12,
            color: 'var(--text-2)',
            marginBottom: 10,
            letterSpacing: '0.01em',
          }}>{label}</p>
          <p style={{ fontSize: 30, fontWeight: 400, color: 'var(--text)', lineHeight: 1, letterSpacing: '-0.02em', fontFamily: "'Newsreader', serif" }}>{value}</p>
          {sub && <p style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 6, lineHeight: 1.4 }}>{sub}</p>}
        </div>
        <div style={{ flexShrink: 0, marginTop: 2 }}>{chart}</div>
      </div>
    </div>
  );
}

// ── Main ─────────────────────────────────────────────────────

export default function DashboardPage() {
  const [metrics, setMetrics] = useState<any>(null);
  const [conversations, setConversations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch('/api/metrics?period=month'),
      apiFetch('/api/conversations?limit=5'),
    ]).then(([m, c]) => {
      setMetrics(m?.data ?? null);
      setConversations(c?.data?.conversations ?? []);
    }).catch(err => {
      setError(err?.message ?? 'Failed to load dashboard');
    }).finally(() => setLoading(false));
  }, []);

  const statusBadge: Record<string, { bg: string; color: string }> = {
    active:         { bg: 'var(--bg-hover)', color: 'var(--text-2)' },
    pending_review: { bg: 'var(--bg-hover)', color: 'var(--text-2)' },
    taken_over:     { bg: 'var(--border)', color: 'var(--text)' },
    resolved:       { bg: 'var(--bg-hover)', color: 'var(--text-3)' },
  };

  const autoRate  = Number(metrics?.automationRate  ?? 0) || 0;
  const escRate   = Number(metrics?.escalationRate  ?? 0) || 0;
  const totalConv = Number(metrics?.totalConversations ?? 0) || 0;
  const aiMsgs    = Number(metrics?.aiMessagesSent  ?? 0) || 0;
  const timeSaved = Number(metrics?.estimatedTimeSavedMins ?? 0) || 0;
  const timeDisplay = timeSaved >= 60 ? `${(timeSaved / 60).toFixed(1)}h` : `${Math.round(timeSaved)}m`;
  const convPts = [0,1,2,3,4,5,6,7].map(i => Math.round(totalConv * Math.pow(i/7, 1.4)));

  return (
    <div style={{ padding: '48px 56px', maxWidth: 1200, fontFamily: "'Inter', sans-serif" }}>
      <div style={{ marginBottom: 48 }}>
        <h1 style={{
          fontFamily: "'Newsreader', serif",
          fontStyle: 'italic',
          fontSize: 32,
          fontWeight: 400,
          color: 'var(--text)',
          marginBottom: 6,
          letterSpacing: '-0.01em',
        }}>Overview</h1>
        <p style={{ fontSize: 12, color: 'var(--text-3)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>Month to date · Live</p>
      </div>

      {loading ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 1 }}>
          {[0,1,2,3].map(i => (
            <div key={i} style={{ background: 'var(--bg-white)', border: '1px solid var(--border)', height: 120 }} />
          ))}
        </div>
      ) : error ? (
        <div style={{ background: 'var(--bg)', border: '1px solid rgba(159,64,61,0.2)', padding: '16px 20px', color: '#9f403d', fontSize: 13 }}>
          {error}
        </div>
      ) : (
        <>
          {/* Metric cards */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 1, marginBottom: 1, outline: '1px solid var(--border)' }}>
            <MetricCard
              label="Automation Rate"
              value={`${(autoRate * 100).toFixed(1)}%`}
              sub="AI handled, no escalation"
              chart={
                <div style={{ position: 'relative', width: 64, height: 64 }}>
                  <RingChart pct={autoRate} />
                  <span style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', fontSize:10, color:'var(--text)' }}>
                    {Math.round(autoRate * 100)}%
                  </span>
                </div>
              }
            />
            <MetricCard
              label="Time Saved"
              value={timeDisplay}
              sub={`${aiMsgs} AI replies sent`}
              chart={<BarSpark value={aiMsgs} max={Math.max(aiMsgs, 20)} />}
            />
            <MetricCard
              label="Conversations"
              value={totalConv}
              sub="This period"
              chart={<SparkLine pts={convPts} />}
            />
            <MetricCard
              label="Escalation Rate"
              value={`${(escRate * 100).toFixed(0)}%`}
              sub="Required firm review"
              chart={
                <div style={{ position: 'relative', width: 64, height: 64 }}>
                  <RingChart pct={escRate} />
                  <span style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', fontSize:10, color:'var(--text)' }}>
                    {Math.round(escRate * 100)}%
                  </span>
                </div>
              }
            />
          </div>

          {/* Recent conversations */}
          <div style={{ marginTop: 56 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 20 }}>
              <h2 style={{
                fontFamily: "'Newsreader', serif",
                fontStyle: 'italic',
                fontSize: 20,
                fontWeight: 400,
                color: 'var(--text)',
              }}>Recent Conversations</h2>
              <Link href="/dashboard/conversations" style={{ fontSize: 11, color: 'var(--text-2)', textDecoration: 'none', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
                View all
              </Link>
            </div>
            {conversations.length === 0 ? (
              <div style={{ border: '1px solid var(--border)', padding: '56px 32px', textAlign: 'center', background: 'var(--bg-white)' }}>
                <p style={{ fontSize: 14, color: 'var(--text-2)', marginBottom: 4 }}>No conversations yet</p>
                <p style={{ fontSize: 12, color: 'var(--text-3)' }}>Client conversations will appear here once they begin</p>
              </div>
            ) : (
              <div style={{ border: '1px solid var(--border)', overflow: 'hidden', background: 'var(--bg-white)' }}>
                {conversations.map((c: any, i: number) => {
                  const badge = statusBadge[c.status] ?? { bg: 'var(--bg-hover)', color: 'var(--text-3)' };
                  const name = c.client?.full_name || c.client?.email || 'Client';
                  const initial = (name[0] ?? 'C').toUpperCase();
                  return (
                    <Link key={c.id} href={`/dashboard/conversations/${c.id}`} style={{ textDecoration: 'none' }}>
                      <div
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 24px', borderBottom: i < conversations.length-1 ? '1px solid var(--bg-hover)' : 'none', transition: 'background 0.1s' }}
                        onMouseEnter={e => (e.currentTarget as HTMLElement).style.background = 'var(--bg)'}
                        onMouseLeave={e => (e.currentTarget as HTMLElement).style.background = 'transparent'}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                          <div style={{ width: 32, height: 32, background: 'var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 600, color: 'var(--text-2)', flexShrink: 0 }}>
                            {initial}
                          </div>
                          <div>
                            <p style={{ fontSize: 13, color: 'var(--text)', fontWeight: 500 }}>{name}</p>
                            <p style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 2 }}>
                              {c.subject || 'No subject'} · {c.message_count || 0} messages
                            </p>
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                          <span style={{ padding: '3px 10px', fontSize: 10, letterSpacing: '0.06em', textTransform: 'uppercase', background: badge.bg, color: badge.color }}>
                            {c.status.replace(/_/g, ' ')}
                          </span>
                          <span style={{ fontSize: 11, color: 'var(--text-4)', minWidth: 68, textAlign: 'right' }}>
                            {new Date(c.updated_at).toLocaleDateString()}
                          </span>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          {metrics?.topFlagReasons?.length > 0 && (
            <div style={{ marginTop: 48 }}>
              <h2 style={{
                fontFamily: "'Newsreader', serif",
                fontStyle: 'italic',
                fontSize: 20,
                fontWeight: 400,
                color: 'var(--text)',
                marginBottom: 20,
              }}>Top Flag Reasons</h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 1, outline: '1px solid var(--border)' }}>
                {metrics.topFlagReasons.slice(0,3).map((r: any) => (
                  <div key={r.reason} style={{ background: 'var(--bg-white)', border: '1px solid var(--border)', padding: '20px 24px' }}>
                    <p style={{ fontSize: 28, fontWeight: 400, color: 'var(--text)', marginBottom: 6, fontFamily: "'Newsreader', serif" }}>{r.count}</p>
                    <p style={{ fontSize: 10, color: 'var(--text-2)', letterSpacing: '0.08em', textTransform: 'uppercase' }}>{r.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
