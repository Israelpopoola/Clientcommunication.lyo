/**
 * lib/utils/webhook-auth.ts
 *
 * Shared-secret authentication for inbound machine-to-machine requests
 * (GHL workflows, Sent.dm, Vercel Cron) that can't carry a user session.
 *
 * Fails closed: if the expected secret isn't configured, every request is rejected.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'crypto';

/** Constant-time string comparison (hashes first so lengths always match). */
export function constantTimeEqual(a: string, b: string): boolean {
  const ha = createHash('sha256').update(a).digest();
  const hb = createHash('sha256').update(b).digest();
  return timingSafeEqual(ha, hb);
}

/**
 * Extracts a presented secret from, in order:
 *   1. `Authorization: Bearer <secret>`   (Vercel Cron)
 *   2. `x-webhook-secret: <secret>`       (GHL custom webhook headers)
 *   3. `?token=<secret>` query param      (providers that only let you set a URL)
 */
function presentedSecret(req: NextRequest): string {
  const auth = req.headers.get('authorization') ?? '';
  if (auth.startsWith('Bearer ')) return auth.slice(7);
  return req.headers.get('x-webhook-secret') ?? req.nextUrl.searchParams.get('token') ?? '';
}

/**
 * Returns a 401 response if the request doesn't carry the secret held in
 * `process.env[envVar]`, or null if it is authorised.
 */
export function requireWebhookSecret(req: NextRequest, envVar: string): NextResponse | null {
  const expected = process.env[envVar];
  const presented = presentedSecret(req);

  if (!expected) {
    console.error(`[webhook-auth] ${envVar} is not set — rejecting request`);
  }
  if (!expected || !presented || !constantTimeEqual(presented, expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return null;
}
