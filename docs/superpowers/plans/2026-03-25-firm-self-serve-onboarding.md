# Firm Self-Serve Onboarding Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow a firm to discover Lyo CC, sign up, configure their Leo AI advisor, and land in their dashboard — entirely self-serve, no manual DB work needed.

**Architecture:** A 3-step client-side wizard at `/signup` POSTs to a new `/api/auth/signup` route that uses the Supabase admin SDK to create the auth user + firms row + profile update in one transaction, then sets the `cc_token` httpOnly cookie (same pattern as `/api/auth/login`) and sends a Resend welcome email. Two new DB columns (`industry`, `greeting_message`) are added to `firms` via a migration file.

**Tech Stack:** Next.js 14 App Router, Supabase admin SDK, Resend (onboarding@resend.dev), httpOnly cookies, inline styles (matches existing codebase style).

---

## File Map

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `app/signup/page.tsx` | 3-step signup wizard UI |
| Create | `app/api/auth/signup/route.ts` | Creates firm + user + sets cookie + sends email |
| Create | `lib/email/send-firm-welcome.ts` | Resend welcome email for new firm admins |
| Create | `supabase/migrations/002_firm_signup_fields.sql` | Adds `industry` + `greeting_message` to firms |
| Modify | `app/page.tsx` | Wire "Request Early Access" CTA to `/signup` |
| Modify | `app/login/page.tsx` | Add "New firm? Create account" link |

---

## Task 1: DB Migration — add `industry` and `greeting_message` to firms

**Files:**
- Create: `supabase/migrations/002_firm_signup_fields.sql`

- [ ] **Step 1: Write the migration file**

```sql
-- 002_firm_signup_fields.sql
-- Adds industry and Leo greeting_message to the firms table.
-- Apply via: Supabase dashboard → SQL Editor, or supabase db push

ALTER TABLE firms
  ADD COLUMN IF NOT EXISTS industry TEXT,
  ADD COLUMN IF NOT EXISTS greeting_message TEXT;
```

- [ ] **Step 2: Apply the migration in Supabase**

Go to Supabase dashboard → SQL Editor → run the file content above.
Confirm both columns exist in the `firms` table schema before continuing.

- [ ] **Step 3: Commit the migration file**

```bash
git add supabase/migrations/002_firm_signup_fields.sql
git commit -m "feat: add industry and greeting_message columns to firms"
```

---

## Task 2: Welcome email — `lib/email/send-firm-welcome.ts`

**Files:**
- Create: `lib/email/send-firm-welcome.ts`

The existing `send-portal-invite.ts` is the reference pattern. Match it exactly (Resend, `onboarding@resend.dev`, inline HTML).

- [ ] **Step 1: Create the file**

```typescript
import { Resend } from 'resend';

const APP_URL = 'https://lyoclientcomm.vercel.app';

export async function sendFirmWelcome({
  email,
  firstName,
  firmName,
}: {
  email: string;
  firstName: string;
  firmName: string;
}) {
  const resend = new Resend(process.env.RESEND_API_KEY);

  await resend.emails.send({
    from: 'Lyo CC <onboarding@resend.dev>',
    to: email,
    subject: `Welcome to Lyo CC — ${firmName} is ready`,
    html: `
<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#f9f9f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 0;">
    <tr>
      <td align="center">
        <table width="520" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;padding:40px;border:1px solid #e8e8e8;">
          <tr>
            <td style="padding-bottom:24px;border-bottom:1px solid #f0f0f0;">
              <div style="width:32px;height:32px;background:#111;border-radius:6px;display:inline-flex;align-items:center;justify-content:center;">
                <span style="color:white;font-size:16px;font-weight:700;line-height:32px;display:block;text-align:center;">L</span>
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding-top:28px;">
              <p style="margin:0 0 16px;font-size:20px;font-weight:600;color:#111;letter-spacing:-0.02em;">
                Welcome, ${firstName}. ${firmName} is live.
              </p>
              <p style="margin:0 0 24px;font-size:15px;color:#555;line-height:1.6;">
                Your firm dashboard is ready. Invite clients, configure Leo, and start handling conversations — all from one place.
              </p>
              <table cellpadding="0" cellspacing="0" style="margin-bottom:28px;">
                <tr>
                  <td style="background:#111;border-radius:6px;padding:12px 24px;">
                    <a href="${APP_URL}/dashboard" style="color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;">
                      Open your dashboard →
                    </a>
                  </td>
                </tr>
              </table>
              <table cellpadding="0" cellspacing="0" style="background:#f5f5f5;border-radius:6px;padding:16px;width:100%;margin-bottom:24px;">
                <tr>
                  <td>
                    <p style="margin:0 0 6px;font-size:12px;color:#999;text-transform:uppercase;letter-spacing:0.05em;">Your login</p>
                    <p style="margin:0 0 4px;font-size:14px;color:#333;"><strong>Dashboard:</strong> ${APP_URL}/login</p>
                    <p style="margin:0;font-size:14px;color:#333;"><strong>Email:</strong> ${email}</p>
                  </td>
                </tr>
              </table>
              <p style="margin:0;font-size:13px;color:#999;line-height:1.6;">
                Need help? Reply to this email and we'll get back to you.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `.trim(),
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add lib/email/send-firm-welcome.ts
git commit -m "feat: add firm welcome email template"
```

---

## Task 3: API route — `app/api/auth/signup/route.ts`

**Files:**
- Create: `app/api/auth/signup/route.ts`

**Key behaviour:**
1. Validate all required fields + slug format
2. Check slug is not already taken (query `firms` table)
3. Create Supabase auth user via `supabaseAdmin.auth.admin.createUser()` with `email_confirm: true` and `user_metadata: { full_name, role: 'firm_user' }`
4. Insert into `firms` table
5. Update `profiles` row to set `firm_id` and `role = 'firm_user'` (the DB trigger auto-creates the profile on user insert, but we still update firm_id which the trigger doesn't know yet)
6. Exchange credentials for JWT via Supabase token endpoint → set `cc_token` httpOnly cookie
7. Fire `sendFirmWelcome` (non-blocking — do not let email failure kill the signup)
8. Return `{ success: true }`

The cookie config must exactly match `/api/auth/login/route.ts`:
```
httpOnly: true, secure: NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 60 * 60
```

- [ ] **Step 1: Create the file**

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { rateLimitStrict } from '@/lib/rate-limit';
import { sendFirmWelcome } from '@/lib/email/send-firm-welcome';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const COOKIE_MAX_AGE = 60 * 60; // 1 hour

const supabaseAdmin = createClient(
  SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const SLUG_RE = /^[a-z0-9-]{2,40}$/;

export async function POST(request: NextRequest) {
  const limit = await rateLimitStrict(request);
  if (limit) return limit;

  let body: Record<string, string>;
  try { body = await request.json(); }
  catch { return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 }); }

  const { firmName, slug, industry, firstName, lastName, email, password,
          confidenceThreshold, approvalMode, greetingMessage } = body;

  // --- Validate required fields ---
  if (!firmName?.trim()) return err('Firm name is required');
  if (!slug?.trim()) return err('Firm identifier is required');
  if (!SLUG_RE.test(slug)) return err('Firm identifier must be 2–40 lowercase letters, numbers, or hyphens');
  if (!firstName?.trim()) return err('First name is required');
  if (!lastName?.trim()) return err('Last name is required');
  if (!email?.trim()) return err('Email is required');
  if (!password || password.length < 8) return err('Password must be at least 8 characters');

  const fullName = `${firstName.trim()} ${lastName.trim()}`;
  const threshold = parseFloat(confidenceThreshold) || 0.75;
  const approval = approvalMode === 'true';

  // --- Check slug uniqueness ---
  const { data: existingFirm } = await supabaseAdmin
    .from('firms')
    .select('id')
    .eq('slug', slug.trim())
    .maybeSingle();
  if (existingFirm) return err('That firm identifier is already taken', 409);

  // --- Create Supabase auth user ---
  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email: email.trim().toLowerCase(),
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, role: 'firm_user' },
  });
  if (authError || !authData.user) {
    if (authError?.message?.includes('already registered')) {
      return err('An account with that email already exists', 409);
    }
    return err(authError?.message || 'Failed to create account', 500);
  }
  const userId = authData.user.id;

  // --- Insert firm ---
  const { data: firm, error: firmError } = await supabaseAdmin
    .from('firms')
    .insert({
      name: firmName.trim(),
      slug: slug.trim(),
      industry: industry?.trim() || null,
      confidence_threshold: threshold,
      approval_mode: approval,
      greeting_message: greetingMessage?.trim() || null,
    })
    .select('id')
    .single();

  if (firmError || !firm) {
    // Clean up the orphaned auth user so signup can be retried
    await supabaseAdmin.auth.admin.deleteUser(userId);
    return err('Failed to create firm', 500);
  }

  // --- Update profile: set firm_id + ensure role = firm_user ---
  // (The DB trigger already created the profile row on user insert)
  await supabaseAdmin
    .from('profiles')
    .update({ firm_id: firm.id, role: 'firm_user', full_name: fullName })
    .eq('id', userId);

  // --- Exchange credentials for JWT → set httpOnly cookie ---
  const tokenRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });
  const tokenData = await tokenRes.json();

  if (!tokenRes.ok || !tokenData.access_token) {
    // Account was created successfully — just can't auto-login. Tell client to use /login.
    return NextResponse.json({ success: true, autoLoginFailed: true });
  }

  const response = NextResponse.json({ success: true });
  response.cookies.set('cc_token', tokenData.access_token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: COOKIE_MAX_AGE,
  });

  // --- Send welcome email (non-blocking) ---
  sendFirmWelcome({ email: email.trim().toLowerCase(), firstName: firstName.trim(), firmName: firmName.trim() })
    .catch(() => { /* email failure must not break signup */ });

  return response;
}

function err(message: string, status = 400) {
  return NextResponse.json({ success: false, error: message }, { status });
}
```

- [ ] **Step 2: Commit**

```bash
git add app/api/auth/signup/route.ts
git commit -m "feat: POST /api/auth/signup — creates firm, user, sets cookie, sends welcome email"
```

---

## Task 4: Signup page — `app/signup/page.tsx`

**Files:**
- Create: `app/signup/page.tsx`

3-step wizard. All state in a single `useState` object. Steps:
- **Step 1 — Your Firm**: firm name (auto-generates slug), slug (editable), industry (text)
- **Step 2 — Your Account**: first name, last name, email, password
- **Step 3 — Configure Leo**: confidence threshold (range 50–100 displayed as %, stored as 0–1), approval mode (toggle), greeting message (textarea)

On final step submit: POST to `/api/auth/signup`. On success `router.replace('/dashboard')`. On `autoLoginFailed: true`, redirect to `/login` with a banner query param.

Style: match `app/login/page.tsx` exactly — `var(--bg)`, Inter font, minimal inline styles, no Tailwind.

- [ ] **Step 1: Create the file**

```typescript
'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { storeUser, apiFetch } from '@/lib/auth-client';

const INDUSTRIES = [
  'Accounting & Tax', 'Legal', 'Financial Planning', 'Insurance',
  'Real Estate', 'Consulting', 'Healthcare', 'Other',
];

function toSlug(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
}

const S = {
  page: {
    minHeight: '100vh', background: 'var(--bg)',
    display: 'flex', flexDirection: 'column' as const,
    alignItems: 'center', justifyContent: 'center',
    fontFamily: "'Inter', sans-serif", padding: '40px 24px',
  },
  wordmark: {
    fontFamily: "'Newsreader', serif", fontStyle: 'italic' as const,
    fontSize: 22, color: 'var(--text)', letterSpacing: '-0.01em', marginBottom: 48,
  },
  card: { width: '100%', maxWidth: 420 },
  stepLabel: {
    fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase' as const,
    color: 'var(--text-4)', marginBottom: 8,
  },
  headline: {
    fontFamily: "'Newsreader', serif", fontStyle: 'italic' as const,
    fontSize: 34, fontWeight: 400, color: 'var(--text)',
    lineHeight: 1.15, marginBottom: 36,
  },
  label: {
    display: 'block' as const, fontSize: 10, fontWeight: 500,
    letterSpacing: '0.12em', textTransform: 'uppercase' as const,
    color: 'var(--text-2)', marginBottom: 8,
  },
  input: {
    display: 'block' as const, width: '100%', padding: '12px 0',
    fontSize: 14, color: 'var(--text)', background: 'transparent',
    border: 'none', borderBottom: '1px solid var(--border-2)',
    outline: 'none', fontFamily: "'Inter', sans-serif", transition: 'border-color 0.2s',
    boxSizing: 'border-box' as const,
  },
  select: {
    display: 'block' as const, width: '100%', padding: '12px 0',
    fontSize: 14, color: 'var(--text)', background: 'transparent',
    border: 'none', borderBottom: '1px solid var(--border-2)',
    outline: 'none', fontFamily: "'Inter', sans-serif", appearance: 'none' as const,
  },
  textarea: {
    display: 'block' as const, width: '100%', padding: '12px 0',
    fontSize: 14, color: 'var(--text)', background: 'transparent',
    border: 'none', borderBottom: '1px solid var(--border-2)',
    outline: 'none', fontFamily: "'Inter', sans-serif", resize: 'vertical' as const,
    minHeight: 80, boxSizing: 'border-box' as const,
  },
  fieldWrap: { marginBottom: 28 },
  hint: { fontSize: 11, color: 'var(--text-4)', marginTop: 6 },
  error: {
    marginBottom: 20, padding: '10px 14px',
    background: 'rgba(159,64,61,0.06)', border: '1px solid rgba(159,64,61,0.2)',
    fontSize: 12, color: '#9f403d', letterSpacing: '0.02em',
  },
  btn: {
    width: '100%', padding: '14px',
    background: 'var(--text)', color: 'var(--bg)',
    border: 'none', fontSize: 11, fontFamily: "'Inter', sans-serif",
    fontWeight: 500, letterSpacing: '0.12em', textTransform: 'uppercase' as const,
    cursor: 'pointer', transition: 'opacity 0.2s', marginTop: 8,
  },
  btnBack: {
    background: 'none', border: 'none', cursor: 'pointer',
    fontSize: 11, color: 'var(--text-3)', padding: '10px 0',
    letterSpacing: '0.08em', textTransform: 'uppercase' as const,
    fontFamily: "'Inter', sans-serif", width: '100%', marginTop: 8,
  },
  toggleRow: {
    display: 'flex', alignItems: 'center',
    justifyContent: 'space-between', paddingBottom: 12,
    borderBottom: '1px solid var(--border)',
  },
  toggleLabel: { fontSize: 14, color: 'var(--text)', fontFamily: "'Inter', sans-serif" },
  toggleSub: { fontSize: 11, color: 'var(--text-3)', marginTop: 2 },
};

export default function SignupPage() {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    firmName: '', slug: '', industry: '',
    firstName: '', lastName: '', email: '', password: '',
    confidenceThreshold: 75, approvalMode: false, greetingMessage: '',
  });

  function set(key: string, value: any) {
    setForm(f => ({ ...f, [key]: value }));
  }

  function handleFirmNameChange(value: string) {
    set('firmName', value);
    set('slug', toSlug(value));
  }

  function validateStep1() {
    if (!form.firmName.trim()) return 'Firm name is required';
    if (!form.slug.trim()) return 'Firm identifier is required';
    if (!/^[a-z0-9-]{2,40}$/.test(form.slug)) return 'Identifier: 2–40 lowercase letters, numbers, or hyphens';
    return null;
  }

  function validateStep2() {
    if (!form.firstName.trim()) return 'First name is required';
    if (!form.lastName.trim()) return 'Last name is required';
    if (!form.email.trim()) return 'Email is required';
    if (form.password.length < 8) return 'Password must be at least 8 characters';
    return null;
  }

  function nextStep() {
    setError('');
    const e = step === 1 ? validateStep1() : validateStep2();
    if (e) { setError(e); return; }
    setStep(s => s + 1);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          firmName: form.firmName,
          slug: form.slug,
          industry: form.industry,
          firstName: form.firstName,
          lastName: form.lastName,
          email: form.email,
          password: form.password,
          confidenceThreshold: String(form.confidenceThreshold / 100),
          approvalMode: String(form.approvalMode),
          greetingMessage: form.greetingMessage,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || 'Signup failed');

      if (data.autoLoginFailed) {
        router.replace('/login?welcome=1');
        return;
      }

      // Cookie is set — fetch profile and store it
      const me = await apiFetch('/api/auth/me');
      storeUser(me.data.user);
      router.replace('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  const stepTitles = ['Your firm.', 'Your account.', 'Configure Leo.'];

  return (
    <div style={S.page}>
      <div style={S.wordmark}>Ly&#333; CC</div>

      <div style={S.card}>
        <p style={S.stepLabel}>Step {step} of 3</p>
        <h1 style={S.headline}>{stepTitles[step - 1]}</h1>

        {error && <div style={S.error}>{error}</div>}

        <form onSubmit={step === 3 ? handleSubmit : (e) => { e.preventDefault(); nextStep(); }}>

          {/* ── Step 1: Firm details ── */}
          {step === 1 && (
            <>
              <div style={S.fieldWrap}>
                <label style={S.label}>Firm Name</label>
                <input style={S.input} type="text" value={form.firmName}
                  onChange={e => handleFirmNameChange(e.target.value)}
                  placeholder="Acme Advisory LLC" required autoFocus />
              </div>

              <div style={S.fieldWrap}>
                <label style={S.label}>Firm Identifier</label>
                <input style={S.input} type="text" value={form.slug}
                  onChange={e => set('slug', toSlug(e.target.value))}
                  placeholder="acme-advisory" required />
                <p style={S.hint}>Unique URL-friendly ID · letters, numbers, hyphens only</p>
              </div>

              <div style={{ ...S.fieldWrap, marginBottom: 36 }}>
                <label style={S.label}>Industry</label>
                <select style={S.select} value={form.industry}
                  onChange={e => set('industry', e.target.value)}>
                  <option value="">Select industry</option>
                  {INDUSTRIES.map(i => <option key={i} value={i}>{i}</option>)}
                </select>
              </div>

              <button type="submit" style={S.btn}>Continue</button>
              <div style={{ marginTop: 24, fontSize: 12, color: 'var(--text-2)', textAlign: 'center' as const }}>
                Already have an account?{' '}
                <a href="/login" style={{ color: 'var(--text)', textDecoration: 'underline' }}>Sign in</a>
              </div>
            </>
          )}

          {/* ── Step 2: Account details ── */}
          {step === 2 && (
            <>
              <div style={{ display: 'flex', gap: 16, marginBottom: 28 }}>
                <div style={{ flex: 1 }}>
                  <label style={S.label}>First Name</label>
                  <input style={S.input} type="text" value={form.firstName}
                    onChange={e => set('firstName', e.target.value)}
                    placeholder="Jane" required autoFocus />
                </div>
                <div style={{ flex: 1 }}>
                  <label style={S.label}>Last Name</label>
                  <input style={S.input} type="text" value={form.lastName}
                    onChange={e => set('lastName', e.target.value)}
                    placeholder="Smith" required />
                </div>
              </div>

              <div style={S.fieldWrap}>
                <label style={S.label}>Email</label>
                <input style={S.input} type="email" value={form.email}
                  onChange={e => set('email', e.target.value)}
                  placeholder="jane@acmeadvisory.com" required />
              </div>

              <div style={{ ...S.fieldWrap, marginBottom: 36 }}>
                <label style={S.label}>Password</label>
                <input style={S.input} type="password" value={form.password}
                  onChange={e => set('password', e.target.value)}
                  placeholder="Min. 8 characters" required />
              </div>

              <button type="submit" style={S.btn}>Continue</button>
              <button type="button" style={S.btnBack} onClick={() => { setError(''); setStep(1); }}>← Back</button>
            </>
          )}

          {/* ── Step 3: Leo configuration ── */}
          {step === 3 && (
            <>
              <div style={{ ...S.fieldWrap }}>
                <label style={S.label}>
                  Confidence Threshold — {form.confidenceThreshold}%
                </label>
                <input
                  type="range" min={50} max={100} step={5}
                  value={form.confidenceThreshold}
                  onChange={e => set('confidenceThreshold', Number(e.target.value))}
                  style={{ width: '100%', marginTop: 8 }}
                />
                <p style={S.hint}>
                  Leo sends replies automatically above this confidence level. Below it, replies are held for your review.
                </p>
              </div>

              <div style={{ ...S.fieldWrap, marginBottom: 28 }}>
                <div style={S.toggleRow}>
                  <div>
                    <p style={S.toggleLabel}>Approval Mode</p>
                    <p style={S.toggleSub}>Hold all Leo replies for your review before sending</p>
                  </div>
                  <input type="checkbox" checked={form.approvalMode}
                    onChange={e => set('approvalMode', e.target.checked)}
                    style={{ width: 18, height: 18, cursor: 'pointer', flexShrink: 0 }} />
                </div>
              </div>

              <div style={{ ...S.fieldWrap, marginBottom: 36 }}>
                <label style={S.label}>Leo Greeting Message <span style={{ color: 'var(--text-4)', fontWeight: 400 }}>(optional)</span></label>
                <textarea style={S.textarea}
                  value={form.greetingMessage}
                  onChange={e => set('greetingMessage', e.target.value)}
                  placeholder="Hi! I'm Leo, your AI advisor from Acme Advisory. How can I help you today?" />
                <p style={S.hint}>Shown to clients when they first open the portal chat.</p>
              </div>

              <button type="submit" style={{ ...S.btn, opacity: loading ? 0.5 : 1 }} disabled={loading}>
                {loading ? 'Creating your account…' : 'Create Account'}
              </button>
              <button type="button" style={S.btnBack} onClick={() => { setError(''); setStep(2); }}>← Back</button>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Commit**

```bash
git add app/signup/page.tsx
git commit -m "feat: 3-step firm signup wizard at /signup"
```

---

## Task 5: Wire up landing page CTA and firm login link

**Files:**
- Modify: `app/page.tsx` — make "Request Early Access" button navigate to `/signup`
- Modify: `app/login/page.tsx` — add "New firm? Create account →" link

### 5a — Landing page

The existing button is:
```jsx
<button className="bg-[#111111] text-white px-12 py-5 font-body text-xs uppercase tracking-[0.18em] hover:bg-[#2a2a2a] transition-colors">
  Request Early Access
</button>
```

- [ ] **Step 1: Replace button with an anchor tag**

Find this exact block in `app/page.tsx` and replace it with:

```jsx
<a href="/signup" className="inline-block bg-[#111111] text-white px-12 py-5 font-body text-xs uppercase tracking-[0.18em] hover:bg-[#2a2a2a] transition-colors">
  Get Started Free
</a>
```

### 5b — Firm login page

- [ ] **Step 2: Read `app/login/page.tsx` and locate the hint paragraph**

The existing hint (below the form) will be near the bottom. Find the closing `</form>` tag and add a "create account" line after it. In `app/login/page.tsx`, after the `<form>` closing tag, add:

```jsx
<p style={{ marginTop: 24, fontSize: 12, color: 'var(--text-2)', textAlign: 'center' as const }}>
  New firm?{' '}
  <a href="/signup" style={{ color: 'var(--text)', textDecoration: 'underline' }}>
    Create an account
  </a>
</p>
```

- [ ] **Step 3: Commit both changes**

```bash
git add app/page.tsx app/login/page.tsx
git commit -m "feat: add /signup CTA to landing page and firm login"
```

---

## Task 6: Add `/api/auth/signup` to middleware PUBLIC_PATHS

**Files:**
- Modify: `middleware.ts`

The middleware currently has:
```typescript
const PUBLIC_PATHS = [
  '/api/auth',
  ...
];
```

`/api/auth` already covers `/api/auth/signup` because it's a prefix match — **no change needed here**. Verify this is correct before moving on by confirming the middleware uses `pathname.startsWith(p)`.

- [ ] **Step 1: Confirm middleware coverage**

Read `middleware.ts` and verify line:
```typescript
if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
```
If this is present, `/api/auth/signup` is already public. No edit needed.

- [ ] **Step 2: Commit (no-op or note)**

If no change was needed, skip the commit. If a fix was required, commit with:
```bash
git add middleware.ts
git commit -m "fix: ensure /api/auth/signup is in public middleware paths"
```

---

## Task 7: Final integration commit

- [ ] **Step 1: Run build to catch any TypeScript errors**

```bash
npm run build
```

Expected: exits with code 0, no type errors.

If errors appear, fix them before proceeding.

- [ ] **Step 2: Push everything**

```bash
git push
```

- [ ] **Step 3: Test the full flow manually on Vercel**

1. Visit `/` → click "Get Started Free" → should land on `/signup`
2. Complete all 3 steps with a real email → should land on `/dashboard`
3. Check Supabase dashboard: confirm new row in `firms`, new row in `profiles` with `role = firm_user` and correct `firm_id`
4. Check Resend dashboard: confirm welcome email was sent
5. Sign out → visit `/login` → sign back in → should land on `/dashboard`
6. Confirm existing firm user accounts are completely unaffected

---

## Spec Coverage Check

| Requirement | Task |
|---|---|
| Collect firm name | Task 4 — Step 1 |
| Collect unique URL-friendly firm identifier (slug) | Task 4 — Step 1 |
| Collect industry | Task 4 — Step 1 + Task 1 migration |
| Collect first + last name | Task 4 — Step 2 |
| Collect email + password | Task 4 — Step 2 |
| Configure confidence threshold | Task 4 — Step 3 |
| Configure approval mode | Task 4 — Step 3 |
| Configure Leo greeting message | Task 4 — Step 3 + Task 1 migration |
| Create firms row | Task 3 API route |
| Create profiles row with firm_user role + firm_id | Task 3 API route |
| Slug must be unique | Task 3 API route (409 check) |
| Set httpOnly cookie (existing auth pattern) | Task 3 API route |
| Welcome email via Resend / onboarding@resend.dev | Task 2 + Task 3 |
| Land on /dashboard after signup | Task 4 handleSubmit |
| Landing page CTA links to signup | Task 5a |
| Firm login page links to signup | Task 5b |
| Firm dashboard auth unaffected | Task 6 (middleware already covers /api/auth/*) |
