# GHL Integration Design
**Date:** 2026-05-15
**Status:** Approved

## Overview

Add a GoHighLevel (GHL) / SmartLev inbound webhook so Leo can receive and respond to client messages sent to the firm's GHL phone number. This runs alongside the existing Sent.dm WhatsApp route — nothing existing is modified.

## Scope

**In scope (Phase 1):**
- Inbound GHL webhook route
- GHL outbound sender helper
- Auto-create Lyo CC profiles for unknown GHL contacts
- Database migration to link firms to GHL sub-accounts

**Out of scope (Phase 2):**
- GHL approval flows (firm approving pending messages from within GHL)
- Multi-firm GHL routing (multiple location IDs per deployment)
- Webhook deduplication
- HMAC webhook signature verification

---

## New Files

```
app/api/ghl/webhook/route.ts
lib/messaging/ghl.ts
supabase/migrations/YYYYMMDD_add_ghl_location_id_to_firms.sql
```

No existing files are modified.

---

## Architecture

### Request flow

```
GHL fires POST → /api/ghl/webhook
  → parse payload
  → rate limit (rateLimitStrict, same as WhatsApp route)
  → look up firm WHERE ghl_location_id = GHL_LOCATION_ID env var
  → look up profile by phone_number + role = 'client'
  → if no profile: call GHL contacts API → create minimal profile
  → find or create conversation (channel = 'ghl')
  → store client message in messages table
  → runAutomationPipeline(firmId, conversationId, clientMessage, firm)
  → if requiresEscalation → send fallback reply via GHL
  → else → send Leo's reply via lib/messaging/ghl.ts
  → return 200 { received: true }
```

### Approach

Option A — thin webhook with inline contact sync. All GHL-specific logic lives in `app/api/ghl/webhook/route.ts`. The contact sync step (calling GHL contacts API + creating the Supabase profile) is a private function inside the route file. `lib/messaging/ghl.ts` is a pure sender helper. This mirrors the shape of the existing WhatsApp route exactly.

---

## Inbound Payload

GHL v2 `InboundMessage` event:

```json
{
  "type": "InboundMessage",
  "locationId": "abc123",
  "contactId": "xyz789",
  "conversationId": "conv_ghl_456",
  "body": "What's the deadline for my quarterly filing?",
  "phone": "+12125551234",
  "messageType": "SMS"
}
```

Fields used:
- `type` — guard; only process `InboundMessage`
- `locationId` — validated against `GHL_LOCATION_ID` env var (security check); if mismatch → `200 { received: true }`. Then used to look up firm via `firms.ghl_location_id`.
- `contactId` — passed to GHL contacts API for profile enrichment
- `conversationId` — outbound reply target
- `body` — Leo pipeline input
- `phone` — profile lookup key

---

## Database Migration

```sql
ALTER TABLE firms ADD COLUMN ghl_location_id TEXT UNIQUE;
```

Nullable. Existing firms are unaffected. The firm admin sets their value via Supabase dashboard or the `/settings` endpoint.

---

## Profile Lookup & Contact Sync

1. `SELECT * FROM profiles WHERE phone_number = $phone AND role = 'client'`
2. If found → proceed to pipeline
3. If not found:
   - `GET https://services.leadconnectorhq.com/contacts/{contactId}` with `Authorization: Bearer GHL_API_KEY` and `Version: 2021-07-28`
   - On success: extract `firstName`, `lastName`, `email`; compute `full_name = [firstName, lastName].filter(Boolean).join(' ') || null`
   - `INSERT INTO profiles (phone_number, full_name, email, firm_id, role, phone_verified) VALUES (..., 'client', true)`
   - On GHL API failure or missing email: insert with `phone_number` only; `full_name` and `email` remain null
   - Never block the pipeline — Leo answers regardless of profile completeness

No phone verification flow. GHL contacts are considered pre-verified by the firm.

---

## Outbound Sender — `lib/messaging/ghl.ts`

```
POST https://services.leadconnectorhq.com/conversations/messages
Authorization: Bearer GHL_API_KEY
Version: 2021-07-28
Body: { type: "SMS", conversationId: string, message: string }
```

Accepts `{ conversationId, message }`. Throws on non-2xx so the webhook handler can catch and log.

---

## Escalation Handling

Matches the existing WhatsApp route with one intentional difference:

| Pipeline decision      | WhatsApp route behavior     | GHL Phase 1 behavior                                      |
|------------------------|-----------------------------|------------------------------------------------------------|
| `shouldAutoSend: true` | Send Leo's reply            | Send Leo's reply                                           |
| `requiresApproval`     | Send Leo's reply immediately| Send Leo's reply immediately                               |
| `requiresEscalation`   | Send Leo's reply + mark conversation `pending_review` | Send fallback reply + mark `pending_review` |

Fallback reply text: `"Thank you for your message — a member of our team will follow up with you shortly."`

Rationale: firm users have no way to approve messages from within GHL in Phase 1, so holding low-confidence responses would result in clients never getting a reply.

---

## Error Handling

| Condition | Behavior |
|-----------|----------|
| Non-`InboundMessage` event type | `200 { received: true }` — silent ignore |
| Missing `phone` or `body` | `200 { received: true }` — no reply sent |
| `locationId` matches no firm | `200 { received: true }` — silent ignore (prevents GHL retry loops) |
| GHL contacts API non-2xx | Log warning, create minimal profile (phone only), continue |
| GHL contacts API returns no email | Create profile with `email: null`, continue |
| Supabase INSERT for new profile fails | Log error, return `200 { received: true }` without running pipeline |
| `runAutomationPipeline` throws | Send fallback reply via GHL, log error |
| GHL outbound send fails | Log error, do not retry (GHL won't retry on a `200`) |

---

## Environment Variables

| Variable | Description |
|----------|-------------|
| `GHL_API_KEY` | GHL Bearer token — used for contacts API and send API |
| `GHL_LOCATION_ID` | GHL sub-account location ID — used to look up the firm in Supabase |

Added to Vercel manually by the user. Not in `.env.example` until confirmed working in production.

---

## Channel Value

GHL messages use `channel = 'ghl'` in the `messages` and `conversations` tables. This distinguishes GHL traffic from Sent.dm WhatsApp/SMS in the dashboard and metrics queries.

---

## Rate Limiting

Same `rateLimitStrict` middleware used by the WhatsApp route, keyed on IP. GHL webhooks originate from a fixed IP range so false positives are not expected in practice.

---

## Testing Approach

- Smoke test with `curl` against local dev server using a sample `InboundMessage` payload
- Manually exercise four paths: known client, unknown client (GHL API succeeds), unknown client (GHL API fails), unrecognised `locationId`
- Existing WhatsApp route and all other routes are untouched — no regression risk
- No automated tests added in Phase 1 (matches existing test posture — no test files in codebase)
