/**
 * middleware.ts — Next.js Edge Middleware
 *
 * Checks for either an httpOnly cookie (cc_token) or a Bearer token
 * on all protected API routes before the request reaches route handlers.
 * Fine-grained role and ownership checks happen inside each route.
 */

import { NextRequest, NextResponse } from 'next/server';

// All /api/auth/* routes handle their own auth
const PUBLIC_PATHS = [
  '/api/auth',
  '/api/cron',           // verified by CRON_SECRET
  '/api/whatsapp',       // verified by SENT_WEBHOOK_SECRET
  '/api/stripe/webhook', // verified by Stripe signature
  '/api/ghl',            // verified by GHL_WEBHOOK_SECRET
  '/_next',
  '/favicon.ico',
];

const PROTECTED_API_PREFIXES = [
  '/api/conversations',
  '/api/messages',
  '/api/qa',
  '/api/keywords',
  '/api/documents',
  '/api/metrics',
  '/api/settings',
  '/api/irs',
  '/api/portal',
  '/api/clients',
  '/api/stripe', // all stripe routes except /webhook above
];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  const isProtectedApi = PROTECTED_API_PREFIXES.some((p) => pathname.startsWith(p));

  if (isProtectedApi) {
    const hasCookie = !!request.cookies.get('cc_token')?.value;
    const authHeader = request.headers.get('Authorization') ?? '';
    const hasBearer = authHeader.startsWith('Bearer ') && authHeader.length > 7;

    if (!hasCookie && !hasBearer) {
      return NextResponse.json(
        { success: false, error: 'Authentication required' },
        { status: 401 }
      );
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/api/:path*'],
};
