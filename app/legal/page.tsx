import Script from 'next/script';

const tailwindConfig = `
  tailwind.config = {
    darkMode: "class",
    theme: {
      extend: {
        colors: {
          "on-background": "#30332f",
          "outline": "#797b77",
          "surface": "#fbf9f6",
          "background": "#fbf9f6",
          "primary": "#5f5e5e",
          "on-surface": "#30332f",
          "on-surface-variant": "#5d605b",
          "outline-variant": "#b1b3ad",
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

export default function LegalPage() {
  return (
    <>
      <Script id="tailwind-config" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: tailwindConfig }} />
      <Script src="https://cdn.tailwindcss.com?plugins=forms,container-queries" strategy="beforeInteractive" />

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
        .prose h2 {
          font-family: 'Playfair Display', serif;
          font-style: italic;
          font-size: 1.75rem;
          color: #111111;
          margin-top: 3rem;
          margin-bottom: 1rem;
          scroll-margin-top: 7rem;
        }
        .prose h3 {
          font-family: 'DM Sans', sans-serif;
          font-size: 0.75rem;
          text-transform: uppercase;
          letter-spacing: 0.12em;
          color: #111111;
          margin-top: 2rem;
          margin-bottom: 0.5rem;
          scroll-margin-top: 7rem;
        }
        .prose p {
          font-family: 'DM Sans', sans-serif;
          font-size: 0.9375rem;
          color: #5d605b;
          line-height: 1.75;
          margin-bottom: 1rem;
        }
        .prose ul {
          list-style: none;
          padding: 0;
          margin-bottom: 1rem;
        }
        .prose ul li {
          font-family: 'DM Sans', sans-serif;
          font-size: 0.9375rem;
          color: #5d605b;
          line-height: 1.75;
          padding-left: 1.25rem;
          position: relative;
        }
        .prose ul li::before {
          content: '—';
          position: absolute;
          left: 0;
          color: #b1b3ad;
        }
        .prose a {
          color: #111111;
          text-decoration: underline;
          text-underline-offset: 3px;
        }
        .prose strong {
          color: #111111;
          font-weight: 500;
        }
      `}</style>

      <div className="lyo-root min-h-screen">

        {/* Nav */}
        <nav className="fixed top-0 w-full z-50 bg-[#FAF8F5] flex justify-between items-center px-6 md:px-16 py-8 border-b border-[#E2E2DD]">
          <a href="/" className="font-headline italic text-2xl text-[#111111]">Ly&#333; CC</a>
          <div className="flex gap-8 items-center">
            <a className="font-body text-xs uppercase tracking-widest text-[#797b77] hover:text-[#111111] transition-colors duration-200" href="/login">Firm Login</a>
            <a className="font-body text-xs uppercase tracking-widest text-[#797b77] hover:text-[#111111] transition-colors duration-200" href="/portal">Client Portal</a>
          </div>
        </nav>

        <main className="pt-40 pb-32 px-6 md:px-16 max-w-4xl mx-auto">

          {/* Page title */}
          <div className="mb-14">
            <span className="font-label text-[0.6875rem] uppercase tracking-[0.15em] text-[#797b77]">Legal</span>
            <h1 className="font-headline italic text-4xl md:text-5xl mt-4 text-[#111111]">Legal &amp; Privacy</h1>
            <p className="mt-4 font-body text-sm text-[#797b77]">Last updated April 2026</p>
          </div>

          {/* Anchor tabs */}
          <div className="flex gap-8 border-b border-[#E2E2DD] mb-16">
            <a
              href="#privacy"
              className="font-body text-xs uppercase tracking-widest pb-4 text-[#111111] border-b-2 border-[#111111] -mb-px"
            >
              Privacy Policy
            </a>
            <a
              href="#terms"
              className="font-body text-xs uppercase tracking-widest pb-4 text-[#797b77] hover:text-[#111111] transition-colors"
            >
              Terms of Service
            </a>
          </div>

          <div className="prose">

            {/* ── PRIVACY POLICY ── */}
            <section id="privacy" style={{ scrollMarginTop: '7rem' }}>
              <h2 style={{ marginTop: 0 }}>Privacy Policy</h2>
              <p>
                This explains what information Ly&#333; Solutions ("we", "us") collects when you use Ly&#333; CC,
                how we use it, and who we share it with. If anything is unclear, email us at{' '}
                <a href="mailto:privacy@lyocc.com">privacy@lyocc.com</a>.
              </p>
            </section>

            <section id="privacy-collect" style={{ scrollMarginTop: '7rem' }}>
              <h3>What We Collect</h3>
              <p>When firms and their clients use Ly&#333; CC, we collect:</p>
              <ul>
                <li><strong>Account information</strong> — names, email addresses, and phone numbers provided during signup or client onboarding.</li>
                <li><strong>Conversation messages</strong> — everything sent through the Leo AI chat, whether via WhatsApp, SMS, or the web portal.</li>
                <li><strong>Uploaded documents</strong> — PDFs and other files clients or firms upload so Leo can reference them.</li>
                <li><strong>IP addresses</strong> — captured for rate limiting and security purposes.</li>
                <li><strong>Usage data</strong> — basic platform activity such as pages visited and features used, collected to keep the service running smoothly.</li>
              </ul>
              <p>We do not collect payment card numbers directly — billing is handled by our payment processor.</p>
            </section>

            <section id="privacy-use" style={{ scrollMarginTop: '7rem' }}>
              <h3>How We Use It</h3>
              <p>
                We use your data to operate the platform — full stop. This means routing messages to Leo,
                letting firms review and approve responses, storing documents you upload, and sending
                transactional emails like portal invitations.
              </p>
              <p>
                We do <strong>not</strong> sell your data. We do <strong>not</strong> use it for advertising.
                We do <strong>not</strong> use client conversation data to train AI models.
                Your firm's data belongs to your firm.
              </p>
            </section>

            <section id="privacy-third-parties" style={{ scrollMarginTop: '7rem' }}>
              <h3>Third Parties</h3>
              <p>Running the platform requires a small number of trusted vendors. Here's exactly who receives your data and why:</p>
              <ul>
                <li><strong>Anthropic</strong> — Messages and uploaded documents are processed by Anthropic's Claude AI to power Leo. Anthropic does not use API data to train its models by default.</li>
                <li><strong>Twilio</strong> — Handles WhatsApp and SMS message delivery. Twilio receives message content and phone numbers for routing purposes.</li>
                <li><strong>Resend</strong> — Sends transactional emails (portal invites, notifications). Resend receives recipient email addresses and message content.</li>
                <li><strong>Supabase</strong> — Stores all platform data including messages, documents, and account records. Data is hosted on AWS in the us-east-1 (N. Virginia) region.</li>
                <li><strong>Vercel</strong> — Hosts the web application. Vercel processes HTTP requests, which includes IP addresses and browser metadata.</li>
                <li><strong>Upstash</strong> — Receives IP addresses for rate limiting. No message content is shared with Upstash.</li>
              </ul>
              <p>We do not share data with any other third parties.</p>
            </section>

            <section id="privacy-retention" style={{ scrollMarginTop: '7rem' }}>
              <h3>Data Retention</h3>
              <p>
                We keep your data for as long as your account is active. When you cancel, all firm and
                client data — including messages, documents, and account records — is permanently deleted
                within 90 days of cancellation.
              </p>
              <p>
                If you need your data deleted sooner, email <a href="mailto:privacy@lyocc.com">privacy@lyocc.com</a> and we'll handle it within 30 days.
              </p>
            </section>

            <section id="privacy-rights" style={{ scrollMarginTop: '7rem' }}>
              <h3>Your Rights</h3>
              <p>You have the right to:</p>
              <ul>
                <li><strong>Access</strong> — request a copy of all data we hold about you.</li>
                <li><strong>Deletion</strong> — ask us to delete your data at any time.</li>
                <li><strong>Export</strong> — receive your data in a portable format (JSON or CSV).</li>
              </ul>
              <p>
                To exercise any of these rights, email <a href="mailto:privacy@lyocc.com">privacy@lyocc.com</a>. We'll respond within 30 days.
              </p>
            </section>

            <section id="privacy-security" style={{ scrollMarginTop: '7rem' }}>
              <h3>Security</h3>
              <ul>
                <li>All data stored in Supabase is encrypted at rest using <strong>AES-256</strong>.</li>
                <li>All data in transit is encrypted via <strong>HTTPS/TLS</strong>.</li>
                <li>Authentication tokens are stored in <strong>httpOnly cookies</strong> — inaccessible to JavaScript and protected against XSS attacks.</li>
                <li>API endpoints are rate-limited to protect against abuse.</li>
              </ul>
              <p>
                If you discover a vulnerability, please report it to <a href="mailto:privacy@lyocc.com">privacy@lyocc.com</a>.
              </p>
            </section>

            <section id="privacy-glba" style={{ scrollMarginTop: '7rem' }}>
              <h3>GLBA Compliance</h3>
              <p>
                Ly&#333; CC is designed to serve accounting firms, tax advisors, and other financial service
                providers subject to the Gramm-Leach-Bliley Act (GLBA). In that relationship, we act as a{' '}
                <strong>service provider</strong> to your firm — we process client financial information on
                your behalf and under your direction.
              </p>
              <p>
                We maintain administrative, technical, and physical safeguards appropriate to the sensitivity
                of the data we process. Your firm remains responsible for your own GLBA compliance, including
                your privacy notices to clients.
              </p>
            </section>

            <section id="privacy-contact" style={{ scrollMarginTop: '7rem' }}>
              <h3>Contact</h3>
              <p>
                For any privacy questions or data requests, contact us at{' '}
                <a href="mailto:privacy@lyocc.com">privacy@lyocc.com</a>. We read every email.
              </p>
            </section>

            {/* Divider */}
            <div className="my-20 border-t border-[#E2E2DD]" />

            {/* ── TERMS OF SERVICE ── */}
            <section id="terms" style={{ scrollMarginTop: '7rem' }}>
              <h2 style={{ marginTop: 0 }}>Terms of Service</h2>
              <p>
                By signing up for Ly&#333; CC, you agree to these terms. If you have questions, email{' '}
                <a href="mailto:legal@lyocc.com">legal@lyocc.com</a>.
              </p>
            </section>

            <section id="terms-disclaimer" style={{ scrollMarginTop: '7rem' }}>
              <h3>Leo Is Not a Professional Advisor</h3>
              <p>
                Leo is an AI assistant. <strong>Leo is not a licensed tax advisor, CPA, attorney, or financial planner.</strong>{' '}
                Nothing Leo says is professional advice. Leo's responses are informational only — they're a
                starting point for a conversation with a qualified professional, not a substitute for one.
              </p>
              <p>
                Tax law is complicated and changes frequently. Leo can make mistakes. Always have a qualified
                professional review AI-generated content before relying on it.
              </p>
            </section>

            <section id="terms-responsibility" style={{ scrollMarginTop: '7rem' }}>
              <h3>Firm Responsibility</h3>
              <p>
                Ly&#333; CC is built for professional firms. The platform includes an approval workflow:{' '}
                <strong>Leo's responses must be reviewed and approved by a firm user before they are sent to a client.</strong>
              </p>
              <p>
                When a firm user approves a message, that firm accepts full responsibility for its content.
                Ly&#333; Solutions is not liable for approved responses that turn out to be inaccurate,
                incomplete, or inappropriate. The approval step is a meaningful professional review — not a formality.
              </p>
            </section>

            <section id="terms-eligibility" style={{ scrollMarginTop: '7rem' }}>
              <h3>Who Can Use This</h3>
              <p>By signing up, you confirm that:</p>
              <ul>
                <li>You are at least 18 years old.</li>
                <li>You are signing up on behalf of a legitimate registered business.</li>
                <li>You have the authority to accept these terms on behalf of that business.</li>
                <li>You will not use the platform for any unlawful purpose.</li>
              </ul>
              <p>We reserve the right to refuse or terminate service at our discretion.</p>
            </section>

            <section id="terms-data" style={{ scrollMarginTop: '7rem' }}>
              <h3>How We Handle Your Data</h3>
              <p>
                Ly&#333; CC processes your firm's data — including client messages and documents — solely to
                operate the platform on your behalf. We act as a service provider, not a data controller for
                your clients' information.
              </p>
              <p>
                <strong>We do not use your firm's data or your clients' data to train AI models.</strong>{' '}
                Your conversation history and uploaded documents are yours. We process them to run the service
                and for nothing else.
              </p>
            </section>

            <section id="terms-billing" style={{ scrollMarginTop: '7rem' }}>
              <h3>Billing &amp; Cancellation</h3>
              <p>Subscriptions are billed monthly in advance.</p>
              <ul>
                <li><strong>Cancellation</strong> — cancel any time from your account settings. Access continues until the end of the current billing period.</li>
                <li><strong>No partial refunds</strong> — we do not pro-rate or refund partial months.</li>
                <li><strong>Data after cancellation</strong> — your data is permanently deleted within 90 days of cancellation.</li>
                <li><strong>Price changes</strong> — we'll give you at least 30 days notice before changing your subscription price.</li>
              </ul>
            </section>

            <section id="terms-liability" style={{ scrollMarginTop: '7rem' }}>
              <h3>Limitation of Liability</h3>
              <p>
                The platform is provided "as is." We don't guarantee uninterrupted service, and we're not
                responsible for decisions made based on Leo's responses.
              </p>
              <p>
                To the maximum extent permitted by law, Ly&#333; Solutions' total liability for any claim
                arising from your use of the platform is capped at{' '}
                <strong>the fees you paid us in the three months prior to the event giving rise to the claim</strong>.
                We are not liable for indirect, incidental, or consequential damages.
              </p>
            </section>

            <section id="terms-governing" style={{ scrollMarginTop: '7rem' }}>
              <h3>Governing Law</h3>
              <p>
                These Terms are governed by the laws of the State of Texas. Any disputes will be resolved
                in the state or federal courts located in Texas, and you consent to personal jurisdiction there.
              </p>
            </section>

          </div>
        </main>

        {/* Footer */}
        <footer className="bg-[#F0EDE8] border-t border-[#E2E2DD] flex justify-between items-center w-full px-16 py-10 font-body text-[0.6875rem] uppercase tracking-[0.05em] text-[#797b77]">
          <div className="opacity-60">© 2025 Ly&#333; Solutions. All rights reserved.</div>
          <div className="flex gap-8">
            <a className="hover:text-[#111111] transition-colors duration-200" href="/legal#privacy">Privacy</a>
            <a className="hover:text-[#111111] transition-colors duration-200" href="/legal#terms">Terms</a>
            <a className="hover:text-[#111111] transition-colors duration-200" href="mailto:legal@lyocc.com">Contact</a>
          </div>
        </footer>

      </div>
    </>
  );
}
