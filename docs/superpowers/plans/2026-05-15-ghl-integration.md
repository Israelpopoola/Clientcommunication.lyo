# GHL Integration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a GoHighLevel inbound webhook so Leo can receive and reply to client messages from GHL/SmartLev, running alongside the existing Sent.dm WhatsApp route without modifying it.

**Architecture:** Thin webhook route at `app/api/ghl/webhook/route.ts` mirrors the shape of the existing WhatsApp route. A pure sender helper at `lib/messaging/ghl.ts` wraps the GHL REST API. New GHL contacts are created as Supabase auth users (required by the `profiles → auth.users` FK) and their profiles are immediately enriched with phone/firm data. A single migration adds `ghl_location_id` to `firms`.

**Tech Stack:** Next.js App Router, Supabase (supabaseAdmin), GHL REST API v2 (`services.leadconnectorhq.com`), existing `runAutomationPipeline`, `rateLimitStrict`

---

## File Map

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `supabase/migrations/006_add_ghl_location_id_to_firms.sql` | Adds `ghl_location_id TEXT UNIQUE` to `firms` |
| Create | `lib/messaging/ghl.ts` | Pure GHL outbound sender helper |
| Create | `app/api/ghl/webhook/route.ts` | Inbound GHL webhook handler |

**No existing files are modified.**

---

## Architecture Note — Profile Creation

`profiles.id` is a FK to `auth.users(id)`. You cannot INSERT into `profiles` directly. The `on_auth_user_created` trigger auto-inserts a profile row whenever `auth.users` gains a new entry. So the contact sync flow is:

1. `supabaseAdmin.auth.admin.createUser(...)` → trigger auto-creates the `profiles` row
2. `supabaseAdmin.from('profiles').update(...)` → set `phone_number`, `phone_verified`, `firm_id`, `full_name`

For contacts with no email from GHL, use a deterministic placeholder: `ghl_${phoneDigitsOnly}@noreply.placeholder`

---

## Task 1: Database Migration

**Files:**
- Create: `supabase/migrations/006_add_ghl_location_id_to_firms.sql`

- [ ] **Step 1: Create the migration file**

Create `supabase/migrations/006_add_ghl_location_id_to_firms.sql` with this content:

```sql
-- 006_add_ghl_location_id_to_firms.sql
-- Adds the GHL sub-account location ID to firms so inbound GHL webhooks
-- can be routed to the correct firm.

ALTER TABLE firms ADD COLUMN IF NOT EXISTS ghl_location_id TEXT UNIQUE;
```

- [ ] **Step 2: Apply the migration**

Run in the Supabase dashboard SQL editor (Project → SQL Editor → New query), or via CLI:

```bash
supabase db push
```

Verify by running:
```sql
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_name = 'firms' AND column_name = 'ghl_location_id';
```

Expected output: one row with `column_name = ghl_location_id`, `data_type = text`, `is_nullable = YES`.

- [ ] **Step 3: Set the firm's ghl_location_id**

In the Supabase dashboard SQL editor, update the firm row with the GHL location ID from the `GHL_LOCATION_ID` env var:

```sql
UPDATE firms
SET ghl_location_id = '<YOUR_GHL_LOCATION_ID>'
WHERE id = '<YOUR_FIRM_UUID>';
```

Verify:
```sql
SELECT id, name, ghl_location_id FROM firms;
```

Expected: the firm row shows the correct `ghl_location_id`.

- [ ] **Step 4: Commit**

```bash
cd "files"
git add supabase/migrations/006_add_ghl_location_id_to_firms.sql
git commit -m "feat: add ghl_location_id column to firms table"
```

---

## Task 2: GHL Sender Helper

**Files:**
- Create: `lib/messaging/ghl.ts`

- [ ] **Step 1: Create lib/messaging/ghl.ts**

Create `lib/messaging/ghl.ts`:

```typescript
const GHL_API_BASE = 'https://services.leadconnectorhq.com';
const GHL_API_VERSION = '2021-07-28';

export async function sendGhlMessage({
  conversationId,
  message,
}: {
  conversationId: string;
  message: string;
}): Promise<void> {
  const apiKey = process.env.GHL_API_KEY;
  if (!apiKey) {
    console.warn('[ghl] GHL_API_KEY not configured — skipping outbound message');
    return;
  }

  const res = await fetch(`${GHL_API_BASE}/conversations/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Version: GHL_API_VERSION,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type: 'SMS',
      conversationId,
      message,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`[ghl] Send failed ${res.status}: ${text}`);
  }
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd "files"
npx tsc --noEmit
```

Expected: no errors. Fix any type errors before continuing.

- [ ] **Step 3: Commit**

```bash
git add lib/messaging/ghl.ts
git commit -m "feat: add GHL outbound sender helper"
```

---

## Task 3: GHL Webhook Route

**Files:**
- Create: `app/api/ghl/webhook/route.ts`

- [ ] **Step 1: Create app/api/ghl/webhook/route.ts**

Create `app/api/ghl/webhook/route.ts` with this exact content:

```typescript
import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { runAutomationPipeline } from '@/lib/automation/decision';
import { rateLimitStrict } from '@/lib/rate-limit';
import { sendGhlMessage } from '@/lib/messaging/ghl';

const GHL_API_BASE = 'https://services.leadconnectorhq.com';
const GHL_API_VERSION = '2021-07-28';
const GHL_ESCALATION_REPLY =
  'Thank you for your message — a member of our team will follow up with you shortly.';

// ---- Contact fetch -----------------------------------------------

interface GhlContactDetails {
  full_name: string | null;
  email: string | null;
}

async function fetchGhlContact(contactId: string): Promise<GhlContactDetails | null> {
  const apiKey = process.env.GHL_API_KEY;
  if (!apiKey || !contactId) return null;

  try {
    const res = await fetch(`${GHL_API_BASE}/contacts/${contactId}`, {
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Version: GHL_API_VERSION,
      },
    });

    if (!res.ok) {
      console.warn(`[ghl] Contacts API ${res.status} for contact ${contactId}`);
      return null;
    }

    const data = await res.json();
    const contact = data.contact ?? data;
    const firstName: string = contact.firstName ?? '';
    const lastName: string = contact.lastName ?? '';

    return {
      full_name: [firstName, lastName].filter(Boolean).join(' ') || null,
      email: contact.email ?? null,
    };
  } catch (err) {
    console.warn('[ghl] fetchGhlContact error:', err);
    return null;
  }
}

// ---- Profile creation --------------------------------------------
// profiles.id is a FK to auth.users — we must create the auth user first.
// The on_auth_user_created trigger auto-inserts the profile row.
// We then update the profile with phone, firm_id, and full_name.

async function createGhlProfile(
  phoneNumber: string,
  firmId: string,
  details: GhlContactDetails | null
): Promise<{ id: string; firm_id: string; full_name: string | null; role: string; email: string } | null> {
  const email =
    details?.email ?? `ghl_${phoneNumber.replace(/\D/g, '')}@noreply.placeholder`;

  const { data: authData, error: authError } =
    await supabaseAdmin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: {
        full_name: details?.full_name ?? null,
        role: 'client',
      },
    });

  if (authError || !authData.user) {
    console.error('[ghl] createUser failed:', authError);
    return null;
  }

  const { data: profile, error: updateError } = await supabaseAdmin
    .from('profiles')
    .update({
      phone_number: phoneNumber,
      phone_verified: true,
      firm_id: firmId,
      full_name: details?.full_name ?? null,
    })
    .eq('id', authData.user.id)
    .select('id, firm_id, full_name, role, email')
    .single();

  if (updateError || !profile) {
    console.error('[ghl] Profile update failed:', updateError);
    return null;
  }

  return profile;
}

// ---- Main handler ------------------------------------------------

export async function POST(req: NextRequest) {
  const limited = await rateLimitStrict(req);
  if (limited) return limited;

  let parsed: any;
  try {
    parsed = await req.json();
  } catch {
    return NextResponse.json({ received: true });
  }

  // Only handle inbound messages — ignore delivery receipts and other events
  if (parsed.type !== 'InboundMessage') {
    return NextResponse.json({ received: true });
  }

  const locationId: string = parsed.locationId ?? '';
  const contactId: string = parsed.contactId ?? '';
  const ghlConversationId: string = parsed.conversationId ?? '';
  const phoneNumber: string = parsed.phone ?? '';
  const messageBody: string = (parsed.body ?? '').trim();

  // Security check: reject webhooks not matching our configured location
  if (!locationId || locationId !== process.env.GHL_LOCATION_ID) {
    return NextResponse.json({ received: true });
  }

  if (!phoneNumber || !messageBody || !ghlConversationId) {
    return NextResponse.json({ received: true });
  }

  // Look up firm by ghl_location_id
  const { data: firm } = await supabaseAdmin
    .from('firms')
    .select('*')
    .eq('ghl_location_id', process.env.GHL_LOCATION_ID)
    .maybeSingle();

  if (!firm) {
    console.warn('[ghl] No firm found for location:', process.env.GHL_LOCATION_ID);
    return NextResponse.json({ received: true });
  }

  // Look up profile by phone number
  let { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('id, firm_id, full_name, role, email')
    .eq('phone_number', phoneNumber)
    .eq('role', 'client')
    .maybeSingle();

  // Auto-create profile for unknown numbers
  if (!profile) {
    const details = await fetchGhlContact(contactId);
    profile = await createGhlProfile(phoneNumber, firm.id, details);

    if (!profile) {
      console.error('[ghl] Could not create profile for phone:', phoneNumber);
      return NextResponse.json({ received: true });
    }
  }

  // Find or create conversation
  let conversation: any = null;

  const { data: existing } = await supabaseAdmin
    .from('conversations')
    .select('*')
    .eq('client_id', profile.id)
    .eq('firm_id', profile.firm_id)
    .not('status', 'eq', 'resolved')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existing) {
    conversation = existing;
  } else {
    const { data: newConv } = await supabaseAdmin
      .from('conversations')
      .insert({
        firm_id: profile.firm_id,
        client_id: profile.id,
        subject: messageBody.slice(0, 80),
        status: 'active',
        channel: 'ghl',
      })
      .select()
      .single();
    conversation = newConv;
  }

  if (!conversation) {
    await sendGhlMessage({
      conversationId: ghlConversationId,
      message: GHL_ESCALATION_REPLY,
    }).catch((err) => console.error('[ghl] send error reply failed:', err));
    return NextResponse.json({ received: true });
  }

  // Store inbound client message
  await supabaseAdmin.from('messages').insert({
    conversation_id: conversation.id,
    sender_id: profile.id,
    sender_type: 'client',
    content: messageBody,
    status: 'sent',
    channel: 'ghl',
  });

  await supabaseAdmin
    .from('conversations')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', conversation.id);

  // Run Leo AI pipeline
  let replyText = GHL_ESCALATION_REPLY;

  try {
    const decision = await runAutomationPipeline({
      firmId: profile.firm_id,
      conversationId: conversation.id,
      clientMessage: messageBody,
      firm,
    });

    const { aiResult } = decision;

    await supabaseAdmin.from('messages').insert({
      conversation_id: conversation.id,
      sender_type: 'ai',
      content: aiResult.content,
      status: 'sent',
      confidence_score: aiResult.confidenceScore,
      source_type: aiResult.sourceType,
      is_flagged: aiResult.flagged,
      flag_reason: aiResult.flagReason,
      channel: 'ghl',
    });

    if (decision.requiresEscalation) {
      await supabaseAdmin
        .from('conversations')
        .update({ status: 'pending_review', updated_at: new Date().toISOString() })
        .eq('id', conversation.id);
      // replyText stays as GHL_ESCALATION_REPLY — do not send low-confidence response
    } else {
      replyText = aiResult.content;
    }
  } catch (err) {
    console.error('[ghl] Pipeline error:', err);
    // replyText stays as GHL_ESCALATION_REPLY
  }

  await sendGhlMessage({ conversationId: ghlConversationId, message: replyText }).catch(
    (err) => console.error('[ghl] Send reply failed:', err)
  );

  return NextResponse.json({ received: true });
}
```

- [ ] **Step 2: Verify TypeScript compiles**

```bash
cd "files"
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add app/api/ghl/webhook/route.ts
git commit -m "feat: add GHL inbound webhook route with contact sync"
```

---

## Task 4: Smoke Test

No automated test infrastructure exists in this codebase. Verify manually with four `curl` calls against the local dev server.

- [ ] **Step 1: Start the dev server**

```bash
cd "files"
npm run dev
```

Expected: server starts on `http://localhost:3000`. Keep it running in a separate terminal.

Set these env vars in `.env.local` before starting (or export them in the terminal running `npm run dev`):

```
GHL_API_KEY=test_key
GHL_LOCATION_ID=loc_abc123
```

- [ ] **Step 2: Test — unknown locationId is silently ignored**

```bash
curl -s -X POST http://localhost:3000/api/ghl/webhook \
  -H "Content-Type: application/json" \
  -d '{"type":"InboundMessage","locationId":"WRONG_LOCATION","contactId":"c1","conversationId":"cv1","phone":"+12125551234","body":"hello"}'
```

Expected response: `{"received":true}` — no error, no profile created.

- [ ] **Step 3: Test — non-InboundMessage event is ignored**

```bash
curl -s -X POST http://localhost:3000/api/ghl/webhook \
  -H "Content-Type: application/json" \
  -d '{"type":"OutboundMessage","locationId":"loc_abc123","conversationId":"cv1","phone":"+12125551234","body":"hello"}'
```

Expected response: `{"received":true}` — no profile created, no pipeline run.

- [ ] **Step 4: Test — known client message reaches the pipeline**

First, find an existing `profiles` row with `role = 'client'` and a `phone_number` set. Get the `phone_number` value and the associated `firm`'s `ghl_location_id`. Then:

```bash
curl -s -X POST http://localhost:3000/api/ghl/webhook \
  -H "Content-Type: application/json" \
  -d '{"type":"InboundMessage","locationId":"<FIRM_GHL_LOCATION_ID>","contactId":"c_existing","conversationId":"cv_ghl_test","phone":"<EXISTING_PHONE>","body":"What documents do I need for my filing?"}'
```

Expected: `{"received":true}`. Check server logs for `[ghl]` output. Check the Supabase `messages` table for two new rows: one `sender_type = 'client'`, one `sender_type = 'ai'` with `channel = 'ghl'`.

- [ ] **Step 5: Test — unknown phone number triggers contact sync**

Use a phone number that has no existing profile. Set `GHL_API_KEY` to a real key or expect `fetchGhlContact` to return `null` (which is the fallback path):

```bash
curl -s -X POST http://localhost:3000/api/ghl/webhook \
  -H "Content-Type: application/json" \
  -d '{"type":"InboundMessage","locationId":"<FIRM_GHL_LOCATION_ID>","contactId":"c_new","conversationId":"cv_ghl_new","phone":"+19175550001","body":"Hi, I have a question about my taxes."}'
```

Expected: `{"received":true}`. Check:
1. `auth.users` in Supabase has a new entry with email `ghl_19175550001@noreply.placeholder` (or real email if GHL API returned one)
2. `profiles` has a new row with `phone_number = '+19175550001'`, `phone_verified = true`, `firm_id` set, `role = 'client'`
3. `messages` has two new rows with `channel = 'ghl'`

- [ ] **Step 6: Final commit**

```bash
cd "files"
git add .
git commit -m "feat: GHL integration — webhook, sender, contact sync, migration"
```

---

## Environment Variables Checklist

Before deploying to Vercel, add these in the Vercel project settings under Environment Variables:

| Variable | Where to find it |
|----------|-----------------|
| `GHL_API_KEY` | GHL / SmartLev → Settings → API Keys |
| `GHL_LOCATION_ID` | GHL → Settings → Business Info → Location ID |

Both variables must be present for the webhook to function. The route fails open (returns `200`) if either is missing rather than erroring, so a missing env var will not cause GHL to retry-loop — but messages will be silently dropped and logged.

---

## Spec Coverage Checklist (self-review)

- [x] Inbound webhook at `app/api/ghl/webhook/route.ts` — Task 3
- [x] GHL sender helper at `lib/messaging/ghl.ts` — Task 2
- [x] `ghl_location_id` migration — Task 1
- [x] Profile lookup by phone number — Task 3, step 1
- [x] Contact sync from GHL contacts API — Task 3, step 1 (`fetchGhlContact`)
- [x] Minimal profile creation (phone only) on GHL API failure — Task 3 (`details` nullable path)
- [x] `full_name` concatenation from `firstName` + `lastName` — Task 3 (`fetchGhlContact`)
- [x] `locationId` security check against `GHL_LOCATION_ID` env var — Task 3, step 1
- [x] Firm lookup via `ghl_location_id` — Task 3, step 1
- [x] `requiresEscalation` → send fallback reply — Task 3, step 1
- [x] `requiresApproval` → send Leo's reply immediately — Task 3, step 1 (no approval check branch)
- [x] `channel = 'ghl'` in messages and conversations — Task 3, step 1
- [x] Rate limiting via `rateLimitStrict` — Task 3, step 1
- [x] Existing WhatsApp route untouched — no modifications in any task
- [x] Smoke test — Task 4
