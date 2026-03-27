# Client Invite Flow — Design Spec

**Date:** 2026-03-27
**Status:** Approved

---

## Goal

Firm users can invite a new client directly from the dashboard Clients page without leaving the page. The system creates the client account, sends a magic-link invite email, and shows the new client in the list immediately.

---

## Architecture

Three targeted changes — no new files required:

| Location | Change |
|---|---|
| `app/api/clients/route.ts` | Add `POST` handler |
| `lib/email/send-portal-invite.ts` | Accept optional `inviteLink` param |
| `app/dashboard/clients/page.tsx` | Add "Add Client" button + drawer + form |

---

## API — `POST /api/clients`

**Request body:**
```json
{ "firstName": "Jane", "lastName": "Smith", "email": "jane@example.com" }
```

**Steps (in order):**

1. `requireFirmUser` — same guard as GET handler
2. Validate: all three fields required, email must be valid format
3. Query `profiles` where `email = input_email AND firm_id = ctx.firmId AND role = 'client'`
   - If found → `409` `"A client with this email already exists in your firm"`
4. Check auth via `supabaseAdmin.auth.admin.listUsers()` for the email
   - If exists in auth but different firm → `409` `"This email is already registered with another firm"`
5. `supabaseAdmin.auth.admin.createUser({ email, email_confirm: true })` — confirmed, no password
6. `supabaseAdmin.from('profiles').insert({ id: user.id, email, full_name, role: 'client', firm_id: ctx.firmId })`
7. `supabaseAdmin.auth.admin.generateLink({ type: 'recovery', email })` — one-time set-password link
8. `sendPortalInvite({ email, name: full_name, inviteLink: link.data.properties.action_link })`
9. Return new client row: `{ id, full_name, email, created_at, conversation_count: 0 }`

**Error responses:**
- `400` — missing/invalid fields
- `409` — duplicate email (two distinct messages, see above)
- `500` — Supabase or Resend failure (email send failure is logged but does not block the 201 — account is created regardless)

---

## Email — `lib/email/send-portal-invite.ts`

Add optional `inviteLink?: string` parameter.

- When `inviteLink` is present: CTA button text becomes **"Set your password & open portal →"**, href is the magic link. Body copy: *"Your advisory firm has set up a client portal account for you. Click below to set your password and access your portal."*
- When `inviteLink` is absent (existing WhatsApp flow): behaviour unchanged — CTA is "Open client portal →" pointing to `PORTAL_URL`.

The login details box always shows portal URL + email. Password line is removed when `inviteLink` is present (they haven't set one yet).

---

## UI — `app/dashboard/clients/page.tsx`

### Topbar
Add "Add Client" button on the right side of the existing topbar, using `btn-primary` class. Clicking sets `drawerOpen = true`.

### Drawer
- `position: fixed, top: 0, right: 0, height: 100vh, width: 360px, zIndex: 50, background: white, borderLeft: 1px solid var(--border)`
- Semi-transparent dark overlay behind it (`position: fixed, inset: 0, background: rgba(0,0,0,0.2), zIndex: 49`)
- Clicking the overlay closes the drawer

### Form (inside drawer)
Three fields, stacked, using existing underline input style:
1. First Name
2. Last Name
3. Email

Buttons: "Send Invite" (primary, full width) + "Cancel" (ghost, below)

### States
| State | Behaviour |
|---|---|
| Submitting | Button shows "Sending…", disabled |
| Success | Drawer closes, toast: *"Invite sent to {email}"* (3s, top-right), new client prepended to `clients` state |
| Duplicate email | Inline error inside drawer, drawer stays open |
| Other error | Inline error inside drawer, drawer stays open |

### Toast
Simple fixed-position div: `position: fixed, top: 20px, right: 20px, zIndex: 100`. Auto-dismisses after 3 seconds. No third-party library.

---

## Duplicate Email Handling

| Scenario | API response | UI message |
|---|---|---|
| Same firm, already a client | 409 | "A client with this email already exists in your firm" |
| Different firm | 409 | "This email is already registered with another firm" |

Both cases show the error inline in the drawer. The form fields remain populated so the firm user can correct the email.

---

## Out of Scope

- Resending an invite to an existing client
- Revoking / deleting a client
- The client's password reset flow (handled by Supabase's existing forgot-password at `/portal`)
