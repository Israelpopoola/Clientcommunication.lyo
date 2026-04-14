import Script from 'next/script';
import {
  MessageCircle, FileText, CheckSquare, Shield, BarChart2,
  BookOpen, Scale, Lock, Mail, ShieldCheck,
  MessageSquare, Cpu, Rocket, Users, ScrollText,
  Mic, PenLine, Calendar, LayoutGrid, Send
} from 'lucide-react';
import SignupForm from '@/components/SignupForm';

const tailwindConfig = `
  tailwind.config = {
    darkMode: "class",
    theme: {
      extend: {
        colors: {
          "inverse-on-surface": "#9e9d9a",
          "primary-fixed-dim": "#d6d4d3",
          "on-background": "#30332f",
          "on-error": "#fff7f6",
          "outline": "#797b77",
          "surface-container-highest": "#e2e3dd",
          "surface-container-lowest": "#ffffff",
          "tertiary-container": "#d0ecff",
          "surface": "#fbf9f6",
          "on-primary-fixed": "#403f3f",
          "secondary-fixed-dim": "#d2d5d5",
          "on-primary-fixed-variant": "#5c5b5b",
          "on-secondary-fixed": "#3c4040",
          "error-container": "#fe8983",
          "surface-dim": "#d9dbd4",
          "tertiary": "#486272",
          "on-primary-container": "#525151",
          "inverse-surface": "#0e0e0d",
          "outline-variant": "#b1b3ad",
          "on-secondary-container": "#4f5253",
          "surface-bright": "#fbf9f6",
          "background": "#fbf9f6",
          "error": "#9f403d",
          "surface-container": "#eeeeea",
          "on-error-container": "#752121",
          "primary-dim": "#535252",
          "on-surface-variant": "#5d605b",
          "inverse-primary": "#ffffff",
          "secondary-fixed": "#e1e3e3",
          "surface-tint": "#5f5e5e",
          "tertiary-dim": "#3c5666",
          "on-primary": "#faf7f6",
          "error-dim": "#4e0309",
          "tertiary-fixed-dim": "#c2def0",
          "secondary-dim": "#505454",
          "secondary-container": "#e1e3e3",
          "primary": "#5f5e5e",
          "on-tertiary-fixed": "#2c4655",
          "primary-container": "#e5e2e1",
          "primary-fixed": "#e5e2e1",
          "on-secondary-fixed-variant": "#595c5d",
          "on-secondary": "#f7f9fa",
          "on-tertiary-fixed-variant": "#486272",
          "on-tertiary": "#f4faff",
          "surface-variant": "#e2e3dd",
          "surface-container-low": "#f5f3f0",
          "tertiary-fixed": "#d0ecff",
          "on-tertiary-container": "#3e5868",
          "on-surface": "#30332f",
          "secondary": "#5c6060",
          "surface-container-high": "#e8e8e3"
        },
        fontFamily: {
          "headline": ["Playfair Display", "serif"],
          "body": ["DM Sans", "sans-serif"],
          "label": ["DM Sans", "sans-serif"]
        },
        borderRadius: {"DEFAULT": "0px", "lg": "0px", "xl": "0px", "full": "9999px"},
      },
    },
  }
`;

export default function HomePage() {
  return (
    <>
      {/* Tailwind CDN config must be defined before the CDN script loads */}
      <Script id="tailwind-config" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: tailwindConfig }} />
      <Script src="https://cdn.tailwindcss.com?plugins=forms,container-queries" strategy="beforeInteractive" />

      {/* Fonts */}
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      <link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;1,400;1,700&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500&display=swap" rel="stylesheet" />

      <style>{`
        .lyo-root {
          background-color: #FAF8F5;
          color: #111111;
          font-family: 'DM Sans', sans-serif;
          -webkit-font-smoothing: antialiased;
        }
        .coming-soon-badge {
          display: inline-flex;
          align-items: center;
          padding: 2px 8px;
          font-size: 9px;
          text-transform: uppercase;
          letter-spacing: 0.1em;
          font-family: 'DM Sans', sans-serif;
          font-weight: 500;
          background-color: #FEF3C7;
          color: #92400E;
          border: 1px solid #FDE68A;
        }
      `}</style>

      <div className="lyo-root">
        {/* TopNavBar */}
        <nav className="fixed top-0 w-full z-50 bg-[#FAF8F5] flex justify-between items-center px-6 md:px-16 py-8 max-w-full border-b border-[#E2E2DD]">
          <div className="font-headline italic text-2xl text-[#111111]">
            Ly&#333; CC
          </div>
          <div className="flex gap-8 items-center">
            <a className="font-body text-xs uppercase tracking-widest text-[#797b77] hover:text-[#111111] transition-colors duration-200" href="/login">Firm Login</a>
            <a className="font-body text-xs uppercase tracking-widest text-[#797b77] hover:text-[#111111] transition-colors duration-200" href="/portal">Client Portal</a>
          </div>
        </nav>

        <main className="pt-32">

          {/* Hero Section — two-column */}
          <section className="px-6 md:px-16 py-[120px] md:py-[160px] max-w-7xl mx-auto">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-16 xl:gap-24 items-center">

              {/* Left: Headline + CTA */}
              <div>
                <h1 className="font-headline italic text-5xl md:text-7xl text-[#111111] leading-[1.08] tracking-tight">
                  Your clients get answers at 10pm.{' '}
                  <span className="block">You get your time back.</span>
                </h1>
                <p className="mt-10 font-body text-lg md:text-xl text-[#5d605b] font-light leading-relaxed max-w-xl">
                  Leo handles client questions on WhatsApp and web automatically, providing document-aware responses that maintain firm compliance.
                </p>
                <div className="mt-12">
                  <a href="#signup" className="inline-block bg-[#111111] text-white px-12 py-5 font-body text-xs uppercase tracking-[0.18em] hover:bg-[#2a2a2a] transition-colors">
                    Get Started Free
                  </a>
                </div>
              </div>

              {/* Right: Chat Preview Card */}
              <div className="flex justify-center lg:justify-end">
                <div className="w-full max-w-[400px] border border-[#DEDBD6] bg-white" style={{ boxShadow: 'none' }}>
                  {/* Browser-chrome header */}
                  <div className="px-5 py-3.5 border-b border-[#DEDBD6] bg-[#FAF8F5] flex items-center gap-3">
                    <div className="flex gap-1.5">
                      <div className="w-2.5 h-2.5 rounded-full bg-[#DEDBD6]" />
                      <div className="w-2.5 h-2.5 rounded-full bg-[#DEDBD6]" />
                      <div className="w-2.5 h-2.5 rounded-full bg-[#DEDBD6]" />
                    </div>
                    <span className="font-body text-[10px] uppercase tracking-widest text-[#797b77] mx-auto pr-8">
                      Leo CC · Client Portal
                    </span>
                  </div>

                  {/* Chat messages */}
                  <div className="p-6 space-y-7 bg-[#FAF8F5] min-h-[280px]">

                    {/* Client message */}
                    <div className="flex flex-col items-end gap-1.5">
                      <span className="font-body text-[9px] uppercase tracking-widest text-[#797b77]">You · 10:14 PM</span>
                      <div className="bg-white border border-[#DEDBD6] px-4 py-3 max-w-[85%]">
                        <p className="font-body text-sm text-[#111111] leading-relaxed">
                          What&apos;s my Q3 estimated tax payment deadline this year?
                        </p>
                      </div>
                    </div>

                    {/* Leo response */}
                    <div className="flex gap-3.5">
                      <div className="w-8 h-8 bg-[#111111] flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-white font-headline italic text-sm leading-none">L</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-2.5">
                          <span className="font-body text-[9px] uppercase tracking-widest text-[#111111] font-semibold">Leo</span>
                          <span className="font-body text-[8px] uppercase tracking-widest text-[#797b77] border border-[#DEDBD6] px-1.5 py-0.5">AI Response</span>
                        </div>
                        <p className="font-headline italic text-[15px] text-[#111111] leading-snug mb-2.5">
                          Your Q3 estimated payment is due September 15.
                        </p>
                        <p className="font-body text-xs text-[#5d605b] leading-relaxed">
                          Based on your uploaded P&amp;L, I&apos;ve prepared a draft summary for Sarah to review before it&apos;s sent to you.
                        </p>
                        <div className="flex gap-4 mt-4">
                          <button className="font-body text-[9px] uppercase tracking-widest text-[#111111] hover:underline flex items-center gap-1.5">
                            <FileText size={10} strokeWidth={1.5} />
                            View Draft
                          </button>
                          <button className="font-body text-[9px] uppercase tracking-widest text-[#111111] hover:underline flex items-center gap-1.5">
                            <Calendar size={10} strokeWidth={1.5} />
                            Schedule Call
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Input bar */}
                  <div className="px-5 py-4 border-t border-[#DEDBD6] bg-white flex items-center gap-3">
                    <span className="flex-1 font-body text-xs text-[#b1b3ad] italic">Message Leo or upload a document...</span>
                    <Send size={14} strokeWidth={1.5} className="text-[#b1b3ad] flex-shrink-0" />
                  </div>
                </div>
              </div>

            </div>
          </section>

          {/* Features Section */}
          <section className="bg-[#FAF8F5] py-[120px] px-6 md:px-16 border-t border-[#E2E2DD]">
            <div className="max-w-7xl mx-auto">
              <div className="mb-20">
                <span className="font-label text-[0.6875rem] uppercase tracking-[0.15em] text-[#797b77]">Capabilities</span>
                <h2 className="font-headline italic text-4xl md:text-5xl mt-5 text-[#111111]">Built for the modern firm.</h2>
              </div>

              {/* Live Today subsection */}
              <div className="mb-6">
                <div className="flex items-center gap-4 mb-14">
                  <span className="font-label text-[0.6875rem] uppercase tracking-[0.15em] text-[#111111]">What&apos;s live today</span>
                  <div className="flex-1 h-px bg-[#E2E2DD]" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-x-14 gap-y-16">
                  <div className="flex flex-col">
                    <MessageCircle size={20} strokeWidth={1.5} className="text-[#5f5e5e] mb-5" />
                    <h3 className="font-headline italic text-xl mb-3 text-[#111111]">WhatsApp-native AI</h3>
                    <p className="font-body text-sm text-[#5d605b] leading-relaxed">Clients message on WhatsApp, Leo responds instantly</p>
                  </div>
                  <div className="flex flex-col">
                    <FileText size={20} strokeWidth={1.5} className="text-[#5f5e5e] mb-5" />
                    <h3 className="font-headline italic text-xl mb-3 text-[#111111]">Document-aware responses</h3>
                    <p className="font-body text-sm text-[#5d605b] leading-relaxed">Leo reads uploaded PDFs and answers from them</p>
                  </div>
                  <div className="flex flex-col">
                    <CheckSquare size={20} strokeWidth={1.5} className="text-[#5f5e5e] mb-5" />
                    <h3 className="font-headline italic text-xl mb-3 text-[#111111]">Firm approval flows</h3>
                    <p className="font-body text-sm text-[#5d605b] leading-relaxed">Review, edit, or reject Leo&apos;s responses before they reach clients</p>
                  </div>
                  <div className="flex flex-col">
                    <Shield size={20} strokeWidth={1.5} className="text-[#5f5e5e] mb-5" />
                    <h3 className="font-headline italic text-xl mb-3 text-[#111111]">Client portal</h3>
                    <p className="font-body text-sm text-[#5d605b] leading-relaxed">Web access for clients to view conversations and upload documents</p>
                  </div>
                  <div className="flex flex-col">
                    <BarChart2 size={20} strokeWidth={1.5} className="text-[#5f5e5e] mb-5" />
                    <h3 className="font-headline italic text-xl mb-3 text-[#111111]">Confidence scoring</h3>
                    <p className="font-body text-sm text-[#5d605b] leading-relaxed">Leo flags low-confidence answers for advisor review</p>
                  </div>
                  <div className="flex flex-col">
                    <BookOpen size={20} strokeWidth={1.5} className="text-[#5f5e5e] mb-5" />
                    <h3 className="font-headline italic text-xl mb-3 text-[#111111]">Knowledge base</h3>
                    <p className="font-body text-sm text-[#5d605b] leading-relaxed">Train Leo on your firm&apos;s specific policies and Q&As</p>
                  </div>
                  <div className="flex flex-col">
                    <Scale size={20} strokeWidth={1.5} className="text-[#5f5e5e] mb-5" />
                    <h3 className="font-headline italic text-xl mb-3 text-[#111111]">IRS publication knowledge</h3>
                    <p className="font-body text-sm text-[#5d605b] leading-relaxed">Leo pulls from IRS publications to answer tax questions</p>
                  </div>
                  <div className="flex flex-col">
                    <Lock size={20} strokeWidth={1.5} className="text-[#5f5e5e] mb-5" />
                    <h3 className="font-headline italic text-xl mb-3 text-[#111111]">Secure document storage</h3>
                    <p className="font-body text-sm text-[#5d605b] leading-relaxed">Encrypted file storage with signed download URLs</p>
                  </div>
                  <div className="flex flex-col">
                    <Mail size={20} strokeWidth={1.5} className="text-[#5f5e5e] mb-5" />
                    <h3 className="font-headline italic text-xl mb-3 text-[#111111]">Transactional email</h3>
                    <p className="font-body text-sm text-[#5d605b] leading-relaxed">Automatic portal invite emails after client onboarding</p>
                  </div>
                  <div className="flex flex-col">
                    <ShieldCheck size={20} strokeWidth={1.5} className="text-[#5f5e5e] mb-5" />
                    <h3 className="font-headline italic text-xl mb-3 text-[#111111]">Rate limiting &amp; security</h3>
                    <p className="font-body text-sm text-[#5d605b] leading-relaxed">Enterprise-grade API protection built in</p>
                  </div>
                </div>
              </div>

              {/* Coming Soon subsection */}
              <div className="mt-20 pt-20 border-t border-[#E2E2DD]">
                <div className="flex items-center gap-4 mb-14">
                  <span className="font-label text-[0.6875rem] uppercase tracking-[0.15em] text-[#797b77]">Coming soon</span>
                  <div className="flex-1 h-px bg-[#E2E2DD]" />
                </div>
                <div className="bg-[#F5F2ED] border border-[#E2E2DD] p-10 md:p-14">
                  <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-4 gap-x-14 gap-y-14">
                    {[
                      { Icon: MessageSquare, title: 'SMS channel', desc: 'Same Leo experience over text message' },
                      { Icon: Cpu, title: 'AI model choice', desc: 'Swap between GPT-4o and Claude Sonnet per firm' },
                      { Icon: Rocket, title: 'Firm onboarding flow', desc: 'Sign up, configure Leo, go live in minutes' },
                      { Icon: Users, title: 'Role hierarchy', desc: 'Owner, Admin, Advisor, Auditor with invite system' },
                      { Icon: ScrollText, title: 'Audit log', desc: 'Every AI action logged with timestamp' },
                      { Icon: Mic, title: 'Voice AI', desc: 'Clients can call and speak to Leo' },
                      { Icon: PenLine, title: 'E-signatures', desc: 'Sign engagement letters inside the portal' },
                      { Icon: Calendar, title: 'Calendar integration', desc: 'Leo can book appointments' },
                      { Icon: LayoutGrid, title: 'Embeddable chat widget', desc: "Add Leo to your firm's own website" },
                    ].map(({ Icon, title, desc }) => (
                      <div key={title} className="flex flex-col">
                        <div className="mb-4">
                          <span className="coming-soon-badge">Coming soon</span>
                        </div>
                        <Icon size={20} strokeWidth={1.5} className="text-[#b1b3ad] mb-4" />
                        <h3 className="font-headline italic text-xl mb-2.5 text-[#797b77]">{title}</h3>
                        <p className="font-body text-sm text-[#b1b3ad] leading-relaxed">{desc}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Leo Editorial Section */}
          <section className="py-[120px] px-6 md:px-16 max-w-7xl mx-auto overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-16 items-center">
              <div className="md:col-span-7">
                <div className="aspect-[4/5] bg-surface-container relative overflow-hidden border border-[#DEDBD6] flex items-center justify-center">
                  <div className="w-full h-full bg-white border border-[#DEDBD6]/50 flex flex-col font-body">
                    {/* Browser-like Header */}
                    <div className="bg-[#FAF8F5] px-4 py-3 border-b border-[#DEDBD6] flex items-center gap-2">
                      <div className="flex gap-1.5">
                        <div className="w-2.5 h-2.5 rounded-full bg-[#DEDBD6]" />
                        <div className="w-2.5 h-2.5 rounded-full bg-[#DEDBD6]" />
                        <div className="w-2.5 h-2.5 rounded-full bg-[#DEDBD6]" />
                      </div>
                      <div className="mx-auto font-body text-[10px] uppercase tracking-widest text-[#797b77]">Client Portal — Secure Communication</div>
                    </div>

                    {/* Chat Interface */}
                    <div className="flex-1 p-8 md:p-12 space-y-10 overflow-y-auto bg-[#FAF8F5]">
                      {/* Client Message */}
                      <div className="max-w-[80%] ml-auto text-right">
                        <span className="font-body text-[10px] uppercase tracking-widest text-[#797b77] block mb-2">You — 10:14 PM</span>
                        <div className="bg-white border border-[#DEDBD6] p-6 inline-block text-left">
                          <p className="font-body text-sm text-[#111111] leading-relaxed">Can you summarize the impact of the new IRS Section 174 regulations on our R&amp;D tax credits for the 2024 filing year?</p>
                        </div>
                      </div>

                      {/* Leo Response */}
                      <div className="max-w-[90%] flex gap-6">
                        <div className="flex-shrink-0">
                          <div className="w-10 h-10 bg-[#111111] flex items-center justify-center">
                            <span className="text-white font-headline italic text-xl">L</span>
                          </div>
                        </div>
                        <div className="space-y-4">
                          <div className="flex items-center gap-3">
                            <span className="font-body text-[10px] uppercase tracking-widest text-[#111111] font-semibold">Leo</span>
                            <span className="font-body px-2 py-0.5 border border-[#DEDBD6] text-[8px] uppercase tracking-tighter text-[#797b77]">AI-Generated Response</span>
                          </div>
                          <div className="space-y-6 text-[#111111]">
                            <p className="font-headline italic text-xl leading-snug">Based on the firm&apos;s internal tax policy and the latest IRS publications, the 2024 regulations require amortization over 5 years (15 years for foreign R&amp;D).</p>
                            <div className="pl-6 border-l border-[#DEDBD6] space-y-4">
                              <p className="font-body text-sm leading-relaxed text-[#5d605b]">
                                For your specific entity, this shift from immediate expensing to capitalization will likely affect your estimated quarterly payments. I&apos;ve prepared a draft analysis based on your Q3 P&amp;L statements for your advisor, Sarah, to review.
                              </p>
                              <div className="flex gap-4">
                                <button className="font-body flex items-center gap-2 text-[10px] uppercase tracking-widest text-[#111111] hover:underline">
                                  <FileText size={12} strokeWidth={1.5} />
                                  View Draft Analysis
                                </button>
                                <button className="font-body flex items-center gap-2 text-[10px] uppercase tracking-widest text-[#111111] hover:underline">
                                  <Calendar size={12} strokeWidth={1.5} />
                                  Schedule Review with Sarah
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Chat Input Placeholder */}
                    <div className="p-6 border-t border-[#DEDBD6] bg-white">
                      <div className="border border-[#DEDBD6] px-4 py-3 flex justify-between items-center">
                        <span className="font-body text-xs text-[#b1b3ad] italic">Type a message or upload a document...</span>
                        <Send size={14} strokeWidth={1.5} className="text-[#b1b3ad]" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="md:col-span-5 md:pl-12 text-[#111111]">
                <span className="font-label text-[0.6875rem] uppercase tracking-[0.15em] text-[#797b77] block mb-8">The Engine</span>
                <h2 className="font-headline italic text-4xl md:text-5xl leading-tight mb-12">
                  Leo: The intelligence behind Client Communications.
                </h2>
                <blockquote className="font-headline text-2xl md:text-3xl leading-relaxed italic text-[#797b77] mb-12">
                  &ldquo;Leo transformed our CC efficiency. It handles the data retrieval so our advisors can focus on the relationships.&rdquo;
                </blockquote>
                <p className="font-body text-[#5d605b] leading-relaxed">
                  Leo is the integrated AI engine powering the Ly&#333; CC platform. More than a simple assistant, Leo is a sophisticated system trained on your firm&apos;s specific knowledge base, ensuring every interaction remains professional, accurate, and perfectly aligned with your workflows.
                </p>
              </div>
            </div>
          </section>

          {/* Pricing Section */}
          <section className="bg-[#EEECEA] py-[120px] px-6 md:px-16 border-t border-[#E2E2DD]">
            <div className="max-w-7xl mx-auto text-center mb-20">
              <h2 className="font-headline italic text-4xl md:text-5xl text-[#111111]">Invest in Clarity</h2>
            </div>
            <div className="max-w-6xl mx-auto">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-[#E2E2DD]">
                {/* Tier 1 */}
                <div className="bg-[#FAF8F5] p-12 flex flex-col items-center text-center">
                  <span className="font-label text-[0.6875rem] uppercase tracking-[0.15em] mb-8 text-[#111111]">Starter</span>
                  <div className="font-headline italic text-4xl mb-2 text-[#111111]">$149</div>
                  <div className="font-body text-xs text-[#797b77] uppercase tracking-widest mb-12">Per Month</div>
                  <ul className="font-body text-sm space-y-6 mb-16 text-[#5d605b]">
                    <li>Up to 50 Clients</li>
                    <li>WhatsApp Integration</li>
                    <li>Basic Document Sync</li>
                  </ul>
                  <a href="#signup" className="block w-full border border-[#111111] py-4 font-body text-[0.6875rem] uppercase tracking-widest text-[#111111] hover:bg-[#111111] hover:text-white transition-colors text-center">Select</a>
                </div>

                {/* Tier 2 */}
                <div className="bg-white p-12 flex flex-col items-center text-center relative">
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 bg-[#111111] text-white px-4 py-1 font-body text-[10px] uppercase tracking-widest">Recommended</div>
                  <span className="font-label text-[0.6875rem] uppercase tracking-[0.15em] mb-8 text-[#111111]">Growth</span>
                  <div className="font-headline italic text-4xl mb-2 text-[#111111]">$299</div>
                  <div className="font-body text-xs text-[#797b77] uppercase tracking-widest mb-12">Per Month</div>
                  <ul className="font-body text-sm space-y-6 mb-16 text-[#5d605b]">
                    <li>Up to 200 Clients</li>
                    <li>Full AI Customization</li>
                    <li>Advanced Approval Flows</li>
                  </ul>
                  <a href="#signup" className="block w-full bg-[#111111] text-white py-4 font-body text-[0.6875rem] uppercase tracking-widest hover:bg-[#2a2a2a] transition-colors text-center">Select</a>
                </div>

                {/* Tier 3 */}
                <div className="bg-[#FAF8F5] p-12 flex flex-col items-center text-center">
                  <span className="font-label text-[0.6875rem] uppercase tracking-[0.15em] mb-8 text-[#111111]">Pro</span>
                  <div className="font-headline italic text-4xl mb-2 text-[#111111]">$499</div>
                  <div className="font-body text-xs text-[#797b77] uppercase tracking-widest mb-12">Per Month</div>
                  <ul className="font-body text-sm space-y-6 mb-16 text-[#5d605b]">
                    <li>Unlimited Clients</li>
                    <li>Custom API Access</li>
                    <li>Dedicated Support</li>
                  </ul>
                  <a href="#signup" className="block w-full border border-[#111111] py-4 font-body text-[0.6875rem] uppercase tracking-widest text-[#111111] hover:bg-[#111111] hover:text-white transition-colors text-center">Select</a>
                </div>
              </div>
            </div>
          </section>
        </main>

        {/* Signup Section */}
        <section id="signup" className="bg-[#FAF8F5] border-t border-[#E2E2DD] py-[120px] px-6 md:px-16">
          <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-16 xl:gap-24 items-start">

            {/* Left: copy */}
            <div className="lg:pt-2">
              <span className="font-label text-[0.6875rem] uppercase tracking-[0.15em] text-[#797b77]">Get started</span>
              <h2 className="font-headline italic text-4xl md:text-5xl mt-5 text-[#111111] leading-tight">
                Your firm live in minutes.
              </h2>
              <p className="mt-8 font-body text-lg text-[#5d605b] font-light leading-relaxed max-w-md">
                Create your account, configure Leo, and start answering client questions automatically — no engineering required.
              </p>
              <ul className="mt-10 space-y-4 font-body text-sm text-[#5d605b]">
                {[
                  'Free to start — no credit card needed',
                  'Leo ready to answer questions on day one',
                  'Full approval controls before anything reaches clients',
                ].map(item => (
                  <li key={item} className="flex items-start gap-3">
                    <span className="mt-0.5 text-[#111111]">—</span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            {/* Right: embedded form */}
            <div className="bg-white border border-[#E2E2DD] p-10 md:p-14">
              <SignupForm />
            </div>

          </div>
        </section>

        {/* Footer */}
        <footer className="bg-[#F0EDE8] border-t border-[#E2E2DD] flex justify-between items-center w-full px-16 py-10 font-body text-[0.6875rem] uppercase tracking-[0.05em] text-[#797b77]">
          <div className="opacity-60">© 2025 Ly&#333; Solutions. All rights reserved.</div>
          <div className="flex gap-8">
            <a className="hover:text-[#111111] transition-colors duration-200" href="/legal">Legal</a>
            <a className="hover:text-[#111111] transition-colors duration-200" href="/legal#privacy">Privacy</a>
            <a className="hover:text-[#111111] transition-colors duration-200" href="/legal#terms">Terms</a>
          </div>
        </footer>
      </div>
    </>
  );
}
