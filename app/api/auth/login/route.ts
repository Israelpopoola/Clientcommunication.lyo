import { NextRequest, NextResponse } from 'next/server';
import { rateLimitStrict } from '@/lib/rate-limit';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const COOKIE_MAX_AGE = 60 * 60; // 1 hour

export async function POST(request: NextRequest) {
  try {
    const limit = await rateLimitStrict(request);
    if (limit) return limit;

    let body: { email?: string; password?: string };
    try { body = await request.json(); }
    catch { return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 }); }

    const { email, password } = body;
    if (!email?.trim() || !password) {
      return NextResponse.json({ success: false, error: 'email and password required' }, { status: 400 });
    }

    let supaRes: Response;
    let data: any;
    try {
      supaRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      const contentType = supaRes.headers.get('content-type') || '';
      const text = await supaRes.text();
      if (!text.trim() || !contentType.includes('application/json')) {
        return NextResponse.json({ success: false, error: 'Authentication service unavailable' }, { status: 503 });
      }
      data = JSON.parse(text);
    } catch {
      return NextResponse.json({ success: false, error: 'Authentication service unavailable' }, { status: 503 });
    }

    if (!supaRes.ok) {
      // Generic error — never reveal whether the email exists
      return NextResponse.json({ success: false, error: 'Invalid credentials' }, { status: 401 });
    }

    const response = NextResponse.json({ success: true });
    response.cookies.set('cc_token', data.access_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: COOKIE_MAX_AGE,
    });
    return response;
  } catch {
    return NextResponse.json({ success: false, error: 'Internal server error' }, { status: 500 });
  }
}
