# Open-source readiness — tie up loose ends

Goal: make the repo safe to publish and easy for a reviewer to clone, run and understand.

## Security (must fix before going public)
- [x] Delete `app/api/debug-invite` — unauthenticated route that creates a user with a hardcoded email/password
- [x] RLS privilege escalation: `profiles_self_access FOR ALL` lets any user set their own `role`/`firm_id` via the anon key → restrict to SELECT
- [x] RLS billing bypass: `firms_firm_user_access FOR ALL` lets firm users set `subscription_status='active'` → restrict to SELECT
- [x] `handle_new_user()` trusts `role` from user-controlled signup metadata → always create `client`
- [x] GHL webhooks (`/api/ghl/webhook`, `/api/ghl/leo-toggle`) are unauthenticated → shared-secret check
- [x] Sent.dm webhook (`/api/whatsapp`) unauthenticated → shared-secret check
- [x] WhatsApp verification: `Math.random` code, code only ever written to logs (generateLink doesn't send email), unlimited guesses → crypto code, emailed via Resend, invalidate on wrong guess
- [x] Stop logging secrets/PII (verification codes, invite links, phone/email payloads, edited message bodies)
- [x] `_inviteLink` (account recovery link for the client) returned to the firm user in API response → remove
- [x] GHL email HTML built from AI output without escaping → escape before markdown conversion

## Correctness
- [x] Cron auth only accepts `x-cron-secret`, but Vercel Cron sends `Authorization: Bearer $CRON_SECRET` → accept both
- [x] `vercel.json` cron config referenced in README but missing → add
- [x] Webhooks share a 5 req/min per-IP limit — all GHL/Sent.dm traffic comes from a handful of IPs → rely on secret auth instead
- [x] Schema drift: code uses tables/columns/RPCs not in migrations (`client_documents`, `whatsapp_verification_codes`, pgvector `embedding` + `match_document_chunks`, `channel`, `phone_number`, `source_label`, storage buckets) → sync migration
- [x] Migration 004 references `document_chunks.source_label` before it exists → add column there
- [x] Duplicate migration versions (two `002_`, two `006_`, `007` duplicates `006_add_ghl…`) → renumber / remove dupe
- [x] Verify migrations apply cleanly on a fresh Postgres + pgvector

## Repo hygiene
- [x] Remove stale `mnt/user-data/outputs/` copy of old code
- [x] Remove committed `.DS_Store` files; fix broken `.gitignore` line (`.DS_Store\n**/.DS_Store` literal)
- [x] `.env.example` missing Stripe / Resend / Upstash / GHL / Sent / app URL / webhook secrets
- [x] ESLint config so `npm run lint` runs non-interactively
- [x] GitHub Actions CI: type-check, lint, build

## Presentation
- [x] README rewrite: what it is, architecture, AI + security design, setup
- [x] LICENSE (MIT), SECURITY.md
- [x] tasks/lessons.md

## Needs owner decision (not done automatically)
- [ ] Git history contains the deleted debug route (real email + password + firm id) → squash history or start a fresh public repo
- [ ] Delete/rotate that test Supabase user; rotate any keys that were ever in `.env*` locally shared

## Review
Verified:
- `tsc --noEmit`, `next lint` (0 errors), `next build`: all pass
- `scripts/test-db.sh` on Postgres 16 + pgvector: full chain applies on an empty DB, the new migration re-applies cleanly, and all 5 security tests pass
- The same attack on the pre-fix schema succeeds: a fresh signup with `{"role":"firm_user"}` becomes staff of any firm. **The production DB is exposed until the new migration is applied.**
- Running server: GHL/Sent.dm/cron return 401 without a valid secret, 200 with one; cron rejects `?token=`; `/api/debug-invite` returns 404
- Lint: disabled `react/no-unescaped-entities` (stylistic only) instead of rewriting 26 lines of UI copy
