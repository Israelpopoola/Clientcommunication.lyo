# Security Policy

## Reporting a vulnerability

Please **don't open a public issue** for security problems. Report privately through
GitHub's private vulnerability reporting (**Security → Report a vulnerability**) or email
privacy@lyocc.com. Expect an acknowledgement within a few days.

Please include the affected endpoint or file, steps to reproduce, and the impact you expect.

## Threat model in brief

| Untrusted input | Control |
|---|---|
| Browser / public Supabase anon key | Postgres RLS on every table; profiles and firms are read-only to their members; privileged RPCs revoked from API roles |
| Signup metadata | Ignored for authorization: new users are always `client` |
| Webhooks (Stripe, GoHighLevel, Sent.dm, Vercel Cron) | Stripe signature; constant-time shared secrets for the rest; fail closed |
| LLM output | HTML-escaped before it goes into email; topic guardrail; confidence and keyword gating before sending |
| Uploaded files | Private buckets, size/type limits, signed URLs after an ownership check |

`npm run test:db` runs the database attack scenarios (privilege escalation, cross-tenant
document reads, billing self-activation) as regression tests, and CI runs them on every push.

## Hardening log

**2026-11-30**: an audit before open-sourcing found and fixed:

- RLS `FOR ALL` policies on `profiles` / `firms` allowed any user to set their own role and
  firm (cross-tenant takeover) and firm users to self-activate billing
- `handle_new_user()` trusted `role` from user-supplied signup metadata
- `SECURITY DEFINER` search RPCs were callable by `anon`, exposing any firm's document chunks
- Storage policies let any firm user read any firm's documents
- GoHighLevel and Sent.dm webhooks were unauthenticated
- WhatsApp verification used `Math.random`, allowed unlimited guesses, and only ever wrote the
  code to logs
- A client's account-recovery link was returned to the firm user and logged
- LLM output was interpolated into email HTML without escaping
- The Stripe billing-portal return URL was taken from the client-controlled `Origin` header
- A debug route created users with hard-coded credentials
