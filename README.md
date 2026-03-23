# Client Communication Automation Platform — Backend

A production-ready backend for automating client communications using AI, built on **Next.js (App Router)** + **Supabase** + **OpenAI/Claude**.

---

## Architecture Overview

```
Client Message
     │
     ▼
POST /api/conversations/:id/messages
     │
     ├─► Store client message in Supabase
     │
     ├─► [AI Pipeline]
     │     ├── 1. Search Preset Q&A (Postgres full-text)
     │     ├── 2. Search Document Chunks (Postgres full-text)
     │     ├── 3. Generate response via LLM (OpenAI / Anthropic)
     │     ├── 4. Score confidence (0.0 – 1.0)
     │     └── 5. Check flag keywords
     │
     └─► [Decision Engine]
           ├── Confidence ≥ threshold + no critical flag → AUTO SEND
           ├── Approval mode ON → HOLD (10–300s) → firm can intercept
           └── Confidence < threshold OR critical keyword → ESCALATE to firm
```

---

## Project Structure

```
client-comm-platform/
├── supabase/
│   └── migrations/
│       ├── 001_initial_schema.sql    # Full DB schema + RLS policies
│       └── 002_rpc_functions.sql     # Postgres RPC functions for search/metrics
│
├── lib/
│   ├── supabase/
│   │   ├── admin.ts                  # Service role client (server-side only)
│   │   └── client.ts                 # User-scoped client (RLS enforced)
│   ├── ai/
│   │   ├── index.ts                  # AI provider abstraction (OpenAI + Anthropic)
│   │   └── confidence.ts             # Confidence score calculator
│   ├── automation/
│   │   ├── search.ts                 # Q&A + document retrieval engine
│   │   └── decision.ts               # Core automation pipeline + decision logic
│   └── utils/
│       ├── auth.ts                   # Auth guards + role helpers
│       ├── metrics.ts                # Firm metrics calculator
│       └── document-parser.ts        # PDF/DOCX text extraction + chunking
│
├── app/api/
│   ├── auth/me/                      # GET - current user profile + role
│   ├── conversations/                # GET list, POST create
│   │   └── [id]/
│   │       ├── route.ts              # GET detail, PATCH status
│   │       └── messages/route.ts     # GET history, POST send (AI pipeline)
│   ├── messages/[id]/route.ts        # PATCH approve/reject/edit AI message
│   ├── qa/                           # GET list, POST create preset Q&A
│   │   └── [id]/route.ts             # GET, PATCH, DELETE
│   ├── keywords/                     # GET list, POST create flag keyword
│   │   └── [id]/route.ts             # PATCH, DELETE
│   ├── documents/route.ts            # GET list, POST upload + ingest
│   ├── metrics/route.ts              # GET firm automation metrics
│   ├── settings/route.ts             # GET + PATCH firm settings
│   └── cron/process-approvals/       # Auto-sends messages past approval window
│
├── types/index.ts                    # All TypeScript types
├── middleware.ts                     # Auth gates for protected routes
├── vercel.json                       # Cron job config
├── .env.example                      # All required env vars
└── package.json
```

---

## Quick Start

### 1. Clone and Install

```bash
git clone <your-repo>
cd client-comm-platform
npm install
```

### 2. Set Up Supabase

1. Create a project at [supabase.com](https://supabase.com)
2. Go to **SQL Editor** and run migrations in order:
   ```
   supabase/migrations/001_initial_schema.sql
   supabase/migrations/002_rpc_functions.sql
   ```
3. Copy your keys from **Project Settings → API**

### 3. Configure Environment Variables

```bash
cp .env.example .env.local
```

Edit `.env.local` with your values:

```env
NEXT_PUBLIC_SUPABASE_URL=https://xxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

AI_PROVIDER=openai
OPENAI_API_KEY=sk-...

CRON_SECRET=your-random-secret
```

### 4. Run Locally

```bash
npm run dev
# API available at http://localhost:3000/api
```

---

## Deploying to Vercel

### Step 1: Push to GitHub

```bash
git add .
git commit -m "Initial backend"
git push origin main
```

### Step 2: Import to Vercel

1. Go to [vercel.com/new](https://vercel.com/new)
2. Import your GitHub repository
3. Framework: **Next.js** (auto-detected)

### Step 3: Set Environment Variables in Vercel

In Vercel Dashboard → Project → Settings → Environment Variables, add:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Your Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Your Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Your Supabase service role key |
| `AI_PROVIDER` | `openai` or `anthropic` |
| `OPENAI_API_KEY` | Your OpenAI key (if using OpenAI) |
| `ANTHROPIC_API_KEY` | Your Anthropic key (if using Anthropic) |
| `CRON_SECRET` | A random string (generate with `openssl rand -hex 32`) |

### Step 4: Deploy

```bash
vercel --prod
```

The cron job in `vercel.json` will automatically run every minute to process approval windows.

---

## API Reference

All endpoints return JSON in the format:
```json
{ "success": true, "data": { ... } }
// or
{ "success": false, "error": "message" }
```

All protected endpoints require:
```
Authorization: Bearer <supabase-jwt>
```

---

### Auth

| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/api/auth/me` | Any | Get current user profile + firm |

---

### Conversations

| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/api/conversations` | Any | List conversations (filtered by role) |
| POST | `/api/conversations` | client | Create conversation |
| GET | `/api/conversations/:id` | Any | Get conversation + messages |
| PATCH | `/api/conversations/:id` | firm_user | Update status, take over, escalate |
| GET | `/api/conversations/:id/messages` | Any | Get message history |
| POST | `/api/conversations/:id/messages` | client | **Send message (triggers AI pipeline)** |

#### POST /api/conversations/:id/messages — Response

```json
{
  "success": true,
  "data": {
    "clientMessage": { "id": "...", "content": "...", "status": "sent" },
    "aiMessage": {
      "id": "...",
      "content": "AI response text",
      "confidence_score": 0.87,
      "is_flagged": false,
      "status": "sent"
    },
    "decision": {
      "autoSent": true,
      "requiresApproval": false,
      "requiresEscalation": false,
      "confidenceScore": 0.87,
      "flagged": false
    }
  }
}
```

---

### Messages (Approval Flow)

| Method | Path | Role | Description |
|---|---|---|---|
| PATCH | `/api/messages/:id` | firm_user | Approve / reject / edit AI message |

#### PATCH /api/messages/:id — Body

```json
{ "action": "approve" }
// or
{ "action": "reject" }
// or
{ "action": "edit_and_send", "edited_content": "Revised text..." }
```

---

### Preset Q&A

| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/api/qa` | firm_user | List Q&A (search, filter by category) |
| POST | `/api/qa` | firm_user | Create Q&A entry |
| GET | `/api/qa/:id` | firm_user | Get single Q&A |
| PATCH | `/api/qa/:id` | firm_user | Update Q&A |
| DELETE | `/api/qa/:id` | firm_user | Delete Q&A |

---

### Flag Keywords

| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/api/keywords` | firm_user | List keywords |
| POST | `/api/keywords` | firm_user | Add keyword |
| PATCH | `/api/keywords/:id` | firm_user | Update keyword |
| DELETE | `/api/keywords/:id` | firm_user | Remove keyword |

Severity levels: `low` → `medium` → `high` → `critical`
- `critical` or `high` keywords in a client message **always** escalate regardless of confidence score.

---

### Documents

| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/api/documents` | firm_user | List uploaded documents |
| POST | `/api/documents` | firm_user | Upload + auto-ingest document |

Upload via multipart/form-data:
```
file: <binary>
name: "Optional display name"
```

Supported: `.pdf`, `.docx`, `.txt` (max 20 MB by default)

---

### Metrics

| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/api/metrics?period=month` | firm_user | Get firm automation metrics |

#### Response

```json
{
  "success": true,
  "data": {
    "period": "month",
    "totalConversations": 142,
    "resolvedConversations": 128,
    "automationRate": 0.7394,
    "automationRatePct": "73.9%",
    "escalationRate": 0.2606,
    "escalationRatePct": "26.1%",
    "avgConfidenceScore": 0.81,
    "totalMessagesSent": 634,
    "aiMessagesSent": 489,
    "firmMessagesSent": 145,
    "flaggedMessages": 23,
    "estimatedTimeSavedMins": 2445,
    "timeSavedDisplay": "40.8 hours",
    "topFlagReasons": [
      { "reason": "Keyword match: \"urgent\" (high)", "count": 12 },
      { "reason": "Keyword match: \"court\" (medium)", "count": 8 }
    ]
  }
}
```

---

### Settings

| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/api/settings` | firm_user | Get firm settings |
| PATCH | `/api/settings` | firm_user | Update settings |

#### PATCH /api/settings — Body

```json
{
  "confidence_threshold": 0.75,
  "approval_mode": true,
  "approval_window_secs": 30,
  "auto_send_enabled": true,
  "avg_manual_response_mins": 5
}
```

---

## Configuration Guide

### Tuning the Confidence Threshold

The `confidence_threshold` (0.0–1.0, default 0.75) controls when the AI auto-sends vs. escalates:

| Threshold | Effect |
|---|---|
| 0.90+ | Very conservative — most messages escalate to firm |
| 0.75 | Balanced — good starting point for most firms |
| 0.60 | Aggressive — AI handles more without review |
| 0.50 | Very aggressive — only escalates very uncertain responses |

Adjust via `PATCH /api/settings` per firm.

### Approval Mode

When `approval_mode: true`, the AI generates a response but holds it for `approval_window_secs` (10–300 seconds) before auto-sending. Firm users see it in the dashboard and can approve, reject, or edit.

The cron job at `/api/cron/process-approvals` (runs every minute via Vercel Cron) auto-sends messages whose window has expired.

### Swapping the AI Model

1. Set `AI_PROVIDER=anthropic` (or `openai`) in env vars
2. Set the corresponding API key
3. Optionally set `ANTHROPIC_MODEL` or `OPENAI_MODEL` to override the default

To add a completely new provider (e.g., Google Gemini):
1. Implement the `AIProvider` interface in `lib/ai/index.ts`
2. Add a case to the `getProvider()` factory
3. Set `AI_PROVIDER=gemini`

---

## Setting Up User Roles

### Creating a Firm

Currently via SQL (add an admin UI endpoint as needed):

```sql
INSERT INTO firms (name, slug, confidence_threshold)
VALUES ('Acme Law', 'acme-law', 0.75);
```

### Creating a Firm User

After they sign up via Supabase Auth:

```sql
UPDATE profiles
SET role = 'firm_user', firm_id = '<firm-uuid>'
WHERE email = 'staff@acmelaw.com';
```

### Client Sign Up

Clients sign up normally — they default to the `client` role automatically.

---

## Database Schema Summary

| Table | Purpose |
|---|---|
| `profiles` | Extends Supabase auth with role + firm |
| `firms` | Firm settings, thresholds, approval config |
| `conversations` | Thread between client and firm |
| `messages` | Individual messages + AI metadata |
| `preset_qa` | Curated Q&A pairs for high-confidence answers |
| `documents` | Uploaded firm documents |
| `document_chunks` | Chunked document text for retrieval |
| `flag_keywords` | Keywords that trigger review/escalation |

All tables have **Row Level Security (RLS)** enabled. Clients can only see their own data. Firm users can only see their firm's data.

---

## Future Expansion Guide

### Adding Vector Search (pgvector)

Replace the `searchPresetQA` and `searchDocuments` functions in `lib/automation/search.ts` with embedding-based similarity search using `pgvector`. The rest of the pipeline stays unchanged.

### Adding Multi-Office Support

Add an `office_id` column to `conversations` and filter accordingly. Firm users would have an office assignment in `profiles`.

### Adding Strict Retrieval-Only Mode

Add a `retrieval_only` flag to `firms`. In `lib/automation/decision.ts`, skip the LLM call if no search results meet a minimum similarity threshold — return an escalation instead.

### Adding Analytics

Use the existing `messages` and `conversations` tables — all data is already captured. Add new RPC functions in `002_rpc_functions.sql` for additional aggregations.

### Webhook Notifications

Add a `webhooks` table and fire HTTP calls when conversations are escalated. The hook point is in `decision.ts` after the escalation decision.

---

## Security Notes

- The `SUPABASE_SERVICE_ROLE_KEY` bypasses RLS. It is **only** used server-side in API routes — never in the browser.
- All API routes validate the JWT from the `Authorization: Bearer` header.
- The cron job is protected by `CRON_SECRET` to prevent unauthorized triggering.
- File uploads are validated by extension and size before storage.
- SQL injection is prevented by using Supabase's parameterised query builder throughout.
