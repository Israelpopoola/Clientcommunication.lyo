'use client';
import { useEffect, useState } from 'react';
import { apiFetch } from '../../../lib/auth-client';

const PERIODS = ['day','week','month','all'];

export default function MetricsPage() {
  const [metrics, setMetrics] = useState<any>(null);
  const [period, setPeriod] = useState('month');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch(`/api/metrics?period=${period}`).then(d => setMetrics(d.data)).finally(() => setLoading(false));
  }, [period]);

  return (
    <div style={{ padding:'52px 56px', maxWidth:1100 }}>
      <div className="animate-in">
        <span className="gold-line" />
        <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', marginBottom:44 }}>
          <div>
            <h1 style={{ fontSize:44, fontFamily:'var(--font-serif)', fontWeight:300, marginBottom:6 }}>Metrics</h1>
            <p style={{ fontSize:12, color:'var(--text-secondary)', letterSpacing:'0.06em', textTransform:'uppercase' }}>Performance & automation analytics</p>
          </div>
          <div style={{ display:'flex', gap:2, background:'var(--border)' }}>
            {PERIODS.map(p => (
              <button key={p} onClick={() => setPeriod(p)} style={{ padding:'8px 18px', fontSize:10, fontWeight: period===p ? 600 : 400, letterSpacing:'0.1em', textTransform:'uppercase', border:'none', background: period===p ? 'var(--gold)' : 'var(--navy)', color: period===p ? 'var(--navy-deep)' : 'var(--text-secondary)', transition:'all 0.15s', cursor:'pointer' }}>
                {p==='all' ? 'All Time' : p.charAt(0).toUpperCase()+p.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </div>
      {loading ? (
        <p style={{ color:'var(--text-muted)', fontSize:12, letterSpacing:'0.08em' }}>Loading...</p>
      ) : !metrics ? null : (
        <>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(2,1fr)', gap:1, marginBottom:1, background:'var(--border)' }} className="animate-in">
            <div style={{ background:'var(--navy)', padding:'36px 40px', position:'relative', overflow:'hidden' }}>
              <div style={{ position:'absolute', top:0, left:0, width:2, height:'100%', background:'var(--gold)' }} />
              <p style={{ fontSize:10, color:'var(--text-muted)', letterSpacing:'0.12em', textTransform:'uppercase', marginBottom:12 }}>Automation Rate</p>
              <p style={{ fontFamily:'var(--font-serif)', fontSize:64, fontWeight:300, color:'var(--gold)', lineHeight:1, marginBottom:8 }}>{metrics.automationRatePct||'—'}</p>
              <p style={{ fontSize:12, color:'var(--text-secondary)' }}>Conversations fully handled by AI without firm intervention</p>
            </div>
            <div style={{ background:'var(--navy)', padding:'36px 40px' }}>
              <p style={{ fontSize:10, color:'var(--text-muted)', letterSpacing:'0.12em', textTransform:'uppercase', marginBottom:12 }}>Time Saved</p>
              <p style={{ fontFamily:'var(--font-serif)', fontSize:64, fontWeight:300, color:'var(--white)', lineHeight:1, marginBottom:8 }}>{metrics.timeSavedDisplay||'—'}</p>
              <p style={{ fontSize:12, color:'var(--text-secondary)' }}>Estimated based on average manual response time</p>
            </div>
          </div>
          <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:1, background:'var(--border)', marginBottom:40 }}>
            {[
              { label:'Total Conversations', value:metrics.totalConversations??'—' },
              { label:'AI Messages Sent', value:metrics.aiMessagesSent??'—' },
              { label:'Escalation Rate', value:metrics.escalationRate ? `${(metrics.escalationRate*100).toFixed(0)}%` : '—' },
              { label:'Avg Confidence', value:metrics.avgConfidenceScore ? `${(metrics.avgConfidenceScore*100).toFixed(0)}%` : '—' },
            ].map(({ label, value }) => (
              <div key={label} style={{ background:'var(--navy)', padding:'24px 28px' }}>
                <p style={{ fontSize:10, color:'var(--text-muted)', letterSpacing:'0.10em', textTransform:'uppercase', marginBottom:10 }}>{label}</p>
                <p style={{ fontFamily:'var(--font-serif)', fontSize:36, fontWeight:300, color:'var(--white)', lineHeight:1 }}>{value}</p>
              </div>
            ))}
          </div>
          {metrics.topFlagReasons?.length > 0 && (
            <div>
              <h2 style={{ fontSize:26, fontFamily:'var(--font-serif)', fontWeight:400, marginBottom:20 }}>Top Escalation Reasons</h2>
              <div style={{ border:'1px solid var(--border)' }}>
                {metrics.topFlagReasons.map((r:any, i:number) => {
                  const max = metrics.topFlagReasons[0].count;
                  const pct = (r.count/max)*100;
                  return (
                    <div key={r.reason} style={{ padding:'16px 24px', borderBottom: i < metrics.topFlagReasons.length-1 ? '1px solid var(--border-subtle)' : 'none' }}>
                      <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:8 }}>
                        <span style={{ fontSize:12, color:'var(--text-primary)', fontWeight:500 }}>{r.reason}</span>
                        <span style={{ fontFamily:'var(--font-serif)', fontSize:20, color:'var(--gold)', fontWeight:300 }}>{r.count}</span>
                      </div>
                      <div style={{ height:2, background:'var(--border-subtle)', width:'100%' }}>
                        <div style={{ height:'100%', background:'var(--gold)', width:`${pct}%`, transition:'width 0.5s ease' }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
