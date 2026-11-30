# Lyō CC — AI client communications for financial advisory firms

[![CI](https://github.com/Israelpopoola/Clientcommunication.lyo/actions/workflows/ci.yml/badge.svg)](https://github.com/Israelpopoola/Clientcommunication.lyo/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-black.svg)](LICENSE)

A multi-tenant SaaS that lets tax and accounting firms hand routine client questions to an AI assistant (**Leo**) without giving up control. Leo answers from the firm's own knowledge base and IRS publications, cites its sources, scores its own confidence, and escalates anything risky or uncertain to a human.

Clients reach Leo through a web portal, **WhatsApp/SMS** (Sent.dm), or the firm's **GoHighLevel** CRM inbox. Firms pay through **Stripe** subscriptions.

**Stack:** Next.js 14 (App Router) · TypeScript · Supabase (Postgres, Auth, Storage, RLS) · pgvector · OpenAI / Anthropic Claude · Stripe · Resend · Upstash Redis · Vercel

---

## What it does

| For the firm | For the client |
|---|---|
| Dashboard of every conversation with confidence scores and flags | Portal chat with Leo, available 24/7 |
| Approve, edit or reject AI replies before they're sent (optional hold window) | WhatsApp/SMS access after verifying their number |
| Curated Q&A, uploaded documents and IRS publications as the knowledge base | Secure PDF upload into the conversation |
| Keyword rules (`low` → `critical`) that force human review | Answers end with a source line ("Source: IRS Publication 17") |
| Metrics: automation rate, escalations, estimated staff hours saved | |
| Per-contact AI on/off switch synced from GoHighLevel | |

---

## Screenshots

<sub>Shown with fictional demo data (`node scripts/screenshots.mjs`): no real firm or client data.</sub>

**Human-in-the-loop review.** Leo's reply mentioned an audit, so it was held. It shows a 58% confidence score and the keyword flag. Staff can approve, edit or reject it.

![Conversation review with a flagged, low-confidence AI reply awaiting approval](docs/screenshots/conversation-review.png)

**Client portal.** Answers grounded in the firm's knowledge base, each ending with a source line.

![Client portal chat with cited IRS publication](docs/screenshots/client-portal.png)

| Firm overview | Automation metrics |
|---|---|
| ![Firm dashboard overview](docs/screenshots/dashboard-overview.png) | ![Metrics page](docs/screenshots/metrics.png) |

**Knowledge base.** Curated Q&A, firm documents and IRS publications that Leo retrieves from.

![Knowledge base](docs/screenshots/knowledge-base.png)

---

## How a message is handled

```
Client message (portal · WhatsApp/SMS · GoHighLevel)
        │
        ▼
┌───────────────────────── AI pipeline (lib/automation/decision.ts) ─────────────────────────┐
│ 1. Retrieve     Preset Q&A (full-text) + document chunks (pgvector cosine, full-text fallback) │
│ 2. Generate     OpenAI or Claude, with retrieved context, conversation history,              │
│                 topic guardrail (tax/accounting only) and source-citation instructions       │
│ 3. Score        0–1 confidence = retrieval quality + query coverage + response quality,      │
│                 penalised for hedging language (lib/ai/confidence.ts)                         │
│ 4. Flag         Firm keyword rules checked against BOTH the client message and the AI reply  │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
        │
        ▼
  Decision ── confident & not flagged ───────────────► auto-send
          ├── approval mode on ──► hold N seconds ───► firm approves / edits / rejects,
          │                                            or cron auto-sends at deadline
          └── low confidence or high/critical flag ──► escalate to firm, client told a person will reply
```

Thresholds, approval window and auto-send are per-firm settings; scoring weights and retrieval limits are env-tunable.

---

## Security design

Client conversations here contain tax and financial details, so the design assumes the browser, the public Supabase anon key and every webhook sender are untrusted.

- **Tenant isolation in the database.** Postgres Row Level Security on every table. Users can read their own profile and their own firm, and cannot write either one. Role and firm membership change only through the server (service role). See `supabase/migrations/20261130000000_schema_sync_and_security_hardening.sql`.
- **No privileged RPCs exposed.** `SECURITY DEFINER` search and metrics functions are revoked from `anon`/`authenticated`, so they can't be called over the public REST API to read another firm's documents.
- **Roles are never taken from user input.** New auth users always start as `client`, whatever signup metadata says.
- **Every webhook is authenticated.** Stripe by signature. GoHighLevel, Sent.dm and Vercel Cron by shared secrets compared in constant time (`lib/utils/webhook-auth.ts`). They fail closed when the secret isn't set.
- **Phone verification you can't brute-force.** CSPRNG 6-digit codes, 10-minute expiry, one guess per code. The reply is the same whether or not an email belongs to a client, so it can't be used to enumerate accounts.
- **AI output is treated as untrusted.** It's HTML-escaped before it goes into outbound emails, kept to a tax/finance scope, and every reply is confidence-scored and keyword-checked before anything is sent.
- **Private file storage.** Buckets are private. Files are served only as short-lived signed URLs after an ownership check.
- **Hardened HTTP.** HSTS, `X-Frame-Options: DENY`, `nosniff`, strict referrer and permissions policies (`next.config.mjs`). Redirect URLs come from config, never from the `Origin` header. Rate limiting via Upstash.
- **No secrets or PII in logs.** Verification codes, invite links, contact details and message bodies are never logged.
- **Regression-tested.** `npm run test:db` builds the schema from scratch and runs the privilege-escalation and cross-tenant attacks against it (`supabase/tests/security_test.sql`). CI runs it on every push.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

---

## Project layout

```
app/
  api/                 Route handlers (auth, conversations, messages, qa, keywords, documents,
                       irs, metrics, settings, clients, portal, stripe, ghl, whatsapp, cron)
  dashboard/           Firm UI
  portal/              Client UI
lib/
  ai/                  Provider abstraction (OpenAI | Anthropic) + confidence scoring
  automation/          Decision engine, knowledge-base search, pgvector RAG
  messaging/ghl.ts     GoHighLevel outbound
  email/               Resend transactional emails
  utils/               Auth guards, webhook auth, document parsing, metrics
supabase/
  migrations/          Schema, RLS, RPCs (apply in filename order)
  tests/               Migration + security regression tests
scripts/
  test-db.sh           Runs migrations + security tests against an empty Postgres
  screenshots.mjs      Regenerates docs/screenshots with mocked demo data
  ingest-irs-publication.ts
```

---

## Running it locally

**Requirements:** Node 20+, a Supabase project, and an OpenAI API key (used for embeddings even when Claude generates the replies).

```bash
git clone https://github.com/Israelpopoola/Clientcommunication.lyo.git
cd Clientcommunication.lyo
npm install
npm run setup                   # creates .env.local and generates all internal secrets
```

Then paste in your **Supabase URL, anon key, service-role key** (Supabase dashboard → **Project Settings → API**) and **OpenAI key**. That's all the app needs to run. Everything else in `.env.local` is optional and only matters if you turn on that integration.

**Database:** apply `supabase/migrations/*.sql` in filename order, either with `supabase db push` or by pasting each file into the Supabase SQL editor. The final migration enables `pgvector` and creates the private storage buckets.

```bash
npm run dev                      # http://localhost:3000
```

Sign up at `/signup` to create a firm and its first staff account. Firm staff invite clients from **Dashboard → Clients**. Client invites are sent by email, so set `RESEND_API_KEY` if you want to try the client portal.

### Checks

```bash
npm run type-check
npm run lint
npm run build

# Schema + security tests, against an EMPTY throwaway database:
docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=postgres pgvector/pgvector:pg16
DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres npm run test:db
```

### Optional integrations

The webhook secrets below are generated for you by `npm run setup`. Each deployment uses its own random value, and you paste it into the provider's webhook settings so your endpoints only accept genuine calls.


| Integration | Env vars | Setup |
|---|---|---|
| Stripe billing | `STRIPE_*`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Point a webhook at `/api/stripe/webhook`. Without a Stripe key, billing is off and new firms start active. |
| Email | `RESEND_API_KEY`, `EMAIL_FROM` | Verify your sending domain in Resend |
| WhatsApp / SMS | `SENT_API_KEY`, `SENT_TEMPLATE_ID`, `SENT_WEBHOOK_SECRET` | Webhook URL `/api/whatsapp?token=<SENT_WEBHOOK_SECRET>` |
| GoHighLevel | `GHL_API_KEY`, `GHL_WEBHOOK_SECRET` | Workflow webhooks to `/api/ghl/webhook` and `/api/ghl/leo-toggle` with header `x-webhook-secret`; set the firm's `ghl_location_id` |
| Rate limiting | `UPSTASH_REDIS_REST_*` | Optional; fails open if unset |

### Deploying

The app deploys to Vercel as-is. `vercel.json` schedules `/api/cron/process-approvals` every minute, which releases held replies when their approval window expires. Per-minute crons need a Vercel Pro plan; on Hobby, change the schedule or call the endpoint from any scheduler with `Authorization: Bearer $CRON_SECRET`.

---

## API overview

All endpoints return `{ "success": true, "data": … }` or `{ "success": false, "error": "…" }`. Authenticated routes accept the `cc_token` httpOnly cookie or `Authorization: Bearer <supabase-jwt>`.

| Area | Endpoints | Who |
|---|---|---|
| Auth | `POST /api/auth/signup` · `login` · `logout` · `GET /api/auth/me` | public / any |
| Conversations | `GET/POST /api/conversations` · `GET/PATCH /api/conversations/:id` · `GET/POST …/:id/messages` | role-scoped |
| Approvals | `PATCH /api/messages/:id` with `{ action: approve \| reject \| edit_and_send }` | firm user |
| Knowledge base | `/api/qa` · `/api/keywords` · `/api/documents` · `/api/irs` | firm user |
| Clients | `/api/clients` · `/api/clients/:id` · `/api/clients/leo` | firm user |
| Portal | `/api/portal/conversations` · `/api/portal/documents` · `/api/documents/upload` | client |
| Insights & config | `GET /api/metrics?period=month` · `GET/PATCH /api/settings` | firm user |
| Billing | `/api/stripe/*` | firm user (webhook: Stripe) |
| Inbound channels | `POST /api/whatsapp` · `POST /api/ghl/webhook` · `POST /api/ghl/leo-toggle` | shared secret |
| Jobs | `GET /api/cron/process-approvals` | `CRON_SECRET` |

---

## License

[MIT](LICENSE)
