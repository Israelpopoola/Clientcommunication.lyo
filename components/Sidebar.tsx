'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { clearToken, getStoredUser } from '../lib/auth-client';

const NAV = [
  { href:'/dashboard', label:'Overview', icon:'◈' },
  { href:'/dashboard/conversations', label:'Conversations', icon:'◻' },
  { href:'/dashboard/knowledge', label:'Knowledge Base', icon:'◧' },
  { href:'/dashboard/documents', label:'Documents', icon:'◱' },
  { href:'/dashboard/keywords', label:'Flag Keywords', icon:'◆' },
  { href:'/dashboard/metrics', label:'Metrics', icon:'◉' },
  { href:'/dashboard/settings', label:'Settings', icon:'◎' },
];

export default function Sidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const user = getStoredUser();
  const firmName = user?.firm?.name || 'Your Firm';

  function handleSignOut() {
    clearToken();
    router.replace('/login');
  }

  return (
    <aside style={{ width:240, minHeight:'100vh', background:'var(--navy)', borderRight:'1px solid var(--border)', display:'flex', flexDirection:'column', position:'fixed', left:0, top:0, bottom:0, zIndex:100 }}>
      <div style={{ padding:'32px 28px 28px', borderBottom:'1px solid var(--border)' }}>
        <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:20 }}>
          <div style={{ width:22, height:22, border:'1px solid var(--gold)', display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
            <div style={{ width:8, height:8, background:'var(--gold)' }} />
          </div>
          <span style={{ fontFamily:'var(--font-sans)', fontSize:11, fontWeight:700, letterSpacing:'0.18em', textTransform:'uppercase', color:'var(--gold)' }}>ClientComm</span>
        </div>
        <div>
          <p style={{ fontSize:13, fontFamily:'var(--font-serif)', color:'var(--white)', fontWeight:400, lineHeight:1.3 }}>{firmName}</p>
          <p style={{ fontSize:10, color:'var(--text-muted)', letterSpacing:'0.06em', textTransform:'uppercase', marginTop:3 }}>Firm Dashboard</p>
        </div>
      </div>
      <nav style={{ flex:1, padding:'20px 0', overflowY:'auto' }}>
        {NAV.map(({ href, label, icon }) => {
          const active = href === '/dashboard' ? pathname === '/dashboard' : pathname.startsWith(href);
          return (
            <Link key={href} href={href} style={{ textDecoration:'none' }}>
              <div style={{ display:'flex', alignItems:'center', gap:12, padding:'10px 28px', fontSize:11, fontWeight: active ? 600 : 400, letterSpacing:'0.08em', textTransform:'uppercase', color: active ? 'var(--gold)' : 'var(--text-secondary)', background: active ? 'var(--gold-dim)' : 'transparent', borderLeft: active ? '2px solid var(--gold)' : '2px solid transparent', transition:'all 0.15s', cursor:'pointer' }}>
                <span style={{ fontSize:14, opacity:0.7 }}>{icon}</span>
                {label}
              </div>
            </Link>
          );
        })}
      </nav>
      <div style={{ padding:'20px 28px', borderTop:'1px solid var(--border)' }}>
        <p style={{ fontSize:11, color:'var(--text-secondary)', letterSpacing:'0.04em', marginBottom:4, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{user?.user?.email || ''}</p>
        <p style={{ fontSize:10, color:'var(--text-muted)', letterSpacing:'0.08em', textTransform:'uppercase', marginBottom:14 }}>{user?.user?.role?.replace('_',' ') || 'Firm User'}</p>
        <button className="btn-ghost" onClick={handleSignOut} style={{ padding:'6px 0', width:'100%', textAlign:'left' }}>Sign Out →</button>
      </div>
    </aside>
  );
}
