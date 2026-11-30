import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { rateLimitStrict } from '@/lib/rate-limit';
import { sendFirmWelcome } from '@/lib/email/send-firm-welcome';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const COOKIE_MAX_AGE = 60 * 60; // 1 hour

const supabaseAdmin = createClient(
  SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

const SLUG_RE = /^[a-z0-9-]{2,40}$/;

function err(message: string, status = 400) {
  return NextResponse.json({ success: false, error: message }, { status });
}

export async function POST(request: NextRequest) {
  const limit = await rateLimitStrict(request);
  if (limit) return limit;

  let body: Record<string, string>;
  try { body = await request.json(); }
  catch { return err('Invalid JSON', 400); }

  const {
    firmName, slug, industry,
    firstName, lastName, email, password,
    confidenceThreshold, approvalMode, greetingMessage,
  } = body;

  // Validate required fields
  if (!firmName?.trim()) return err('Firm name is required');
  if (!slug?.trim()) return err('Firm identifier is required');
  if (!SLUG_RE.test(slug)) return err('Firm identifier must be 2–40 lowercase letters, numbers, or hyphens');
  if (!firstName?.trim()) return err('First name is required');
  if (!lastName?.trim()) return err('Last name is required');
  if (!email?.trim()) return err('Email is required');
  if (!password || password.length < 8) return err('Password must be at least 8 characters');

  const fullName = `${firstName.trim()} ${lastName.trim()}`;
  const threshold = parseFloat(confidenceThreshold) || 0.75;
  const approval = approvalMode === 'true';

  // Check slug uniqueness
  const { data: existingFirm } = await supabaseAdmin
    .from('firms')
    .select('id')
    .eq('slug', slug.trim())
    .maybeSingle();
  if (existingFirm) return err('That firm identifier is already taken', 409);

  // Create Supabase auth user
  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email: email.trim().toLowerCase(),
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName, role: 'firm_user' },
  });

  if (authError || !authData.user) {
    if (authError?.message?.includes('already registered')) {
      return err('An account with that email already exists', 409);
    }
    return err(authError?.message || 'Failed to create account', 500);
  }
  const userId = authData.user.id;

  // Insert firm row
  const { data: firm, error: firmError } = await supabaseAdmin
    .from('firms')
    .insert({
      name: firmName.trim(),
      slug: slug.trim(),
      industry: industry?.trim() || null,
      confidence_threshold: threshold,
      approval_mode: approval,
      greeting_message: greetingMessage?.trim() || null,
      // Billing is optional: with no Stripe key configured (e.g. a self-hosted
      // or local install) firms start active instead of being sent to /pay.
      ...(!process.env.STRIPE_SECRET_KEY && { subscription_status: 'active' }),
    })
    .select('id')
    .single();

  if (firmError || !firm) {
    // Clean up orphaned auth user so signup can be retried with the same email
    await supabaseAdmin.auth.admin.deleteUser(userId);
    return err('Failed to create firm', 500);
  }

  // Update profile: set firm_id + role (trigger auto-created the profile row)
  await supabaseAdmin
    .from('profiles')
    .update({ firm_id: firm.id, role: 'firm_user', full_name: fullName })
    .eq('id', userId);

  // Exchange credentials for JWT to set httpOnly cookie
  const tokenRes = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });
  const tokenData = await tokenRes.json();

  if (!tokenRes.ok || !tokenData.access_token) {
    // Account created successfully — auto-login failed, redirect to manual login
    return NextResponse.json({ success: true, autoLoginFailed: true });
  }

  const response = NextResponse.json({ success: true });
  response.cookies.set('cc_token', tokenData.access_token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: COOKIE_MAX_AGE,
  });

  // Send welcome email — non-blocking, must not break signup on failure
  sendFirmWelcome({
    email: email.trim().toLowerCase(),
    firstName: firstName.trim(),
    firmName: firmName.trim(),
  }).catch(() => {});

  return response;
}
