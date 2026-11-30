import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { sendPortalInvite } from '@/lib/email/send-portal-invite';

// ── GET /api/clients ──────────────────────────────────────────────────────────
export async function GET(req: NextRequest) {
  const result = await requireFirmUser(req);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id, full_name, email, phone_number, phone_verified, leo_enabled, created_at, updated_at')
    .eq('firm_id', ctx.firmId)
    .eq('role', 'client')
    .order('updated_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const clientIds = (data || []).map(c => c.id);
  let convCounts: Record<string, number> = {};
  if (clientIds.length > 0) {
    const { data: convs } = await supabaseAdmin
      .from('conversations')
      .select('client_id')
      .in('client_id', clientIds);
    for (const c of convs || []) {
      convCounts[c.client_id] = (convCounts[c.client_id] || 0) + 1;
    }
  }

  const enriched = (data || []).map(c => ({
    ...c,
    conversation_count: convCounts[c.id] || 0,
  }));

  return NextResponse.json({ data: enriched });
}

// ── POST /api/clients ─────────────────────────────────────────────────────────
export async function POST(req: NextRequest) {
  const result = await requireFirmUser(req);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: { firstName?: string; lastName?: string; email?: string };
  try { body = await req.json(); }
  catch { return NextResponse.json({ success: false, error: 'Invalid JSON' }, { status: 400 }); }

  const { firstName, lastName, email } = body;

  if (!firstName?.trim() || !lastName?.trim() || !email?.trim()) {
    return NextResponse.json({ success: false, error: 'First name, last name, and email are required' }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return NextResponse.json({ success: false, error: 'Invalid email address' }, { status: 400 });
  }

  const normalizedEmail = email.trim().toLowerCase();
  const fullName = `${firstName.trim()} ${lastName.trim()}`;

  // Check: already a client in this firm
  const { data: existingProfile } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('email', normalizedEmail)
    .eq('firm_id', ctx.firmId)
    .eq('role', 'client')
    .maybeSingle();

  if (existingProfile) {
    return NextResponse.json(
      { success: false, error: 'A client with this email already exists in your firm' },
      { status: 409 }
    );
  }

  // Check: email exists in profiles under a different firm
  const { data: otherFirmProfile } = await supabaseAdmin
    .from('profiles')
    .select('firm_id')
    .eq('email', normalizedEmail)
    .neq('firm_id', ctx.firmId)
    .maybeSingle();

  if (otherFirmProfile) {
    return NextResponse.json(
      { success: false, error: 'This email is already registered with another firm' },
      { status: 409 }
    );
  }

  // Create auth user (confirmed, no password)
  // NOTE: passing user_metadata.full_name so the on_auth_user_created trigger
  // sets full_name on the auto-inserted profile row before we update it.
  const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
    email: normalizedEmail,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (createError || !newUser.user) {
    console.error('[POST /api/clients] createUser failed:', createError?.message, createError);
    return NextResponse.json(
      { success: false, error: createError?.message || 'Failed to create user' },
      { status: 500 }
    );
  }

  // Update the profile auto-created by the on_auth_user_created trigger.
  // The trigger already inserted id/email/full_name/role — we just need to
  // set firm_id (and confirm full_name in case metadata wasn't applied yet).
  const { data: profile, error: profileError } = await supabaseAdmin
    .from('profiles')
    .update({
      full_name: fullName,
      role: 'client',
      firm_id: ctx.firmId,
    })
    .eq('id', newUser.user.id)
    .select('id, full_name, email, created_at')
    .single();

  if (profileError || !profile) {
    console.error('[POST /api/clients] profile update failed:', profileError?.message, profileError);
    // Clean up orphaned auth user
    await supabaseAdmin.auth.admin.deleteUser(newUser.user.id);
    return NextResponse.json(
      { success: false, error: 'Failed to create client profile' },
      { status: 500 }
    );
  }

  // Generate magic set-password link
  const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
    type: 'recovery',
    email: normalizedEmail,
  });
  const inviteLink = linkError ? undefined : linkData?.properties?.action_link;

  // With email configured, the set-password link goes only to the client's inbox.
  // Without it (local or self-hosted installs), there is no other way to deliver it,
  // so the firm user who just created this brand-new account gets the link to pass on.
  const emailConfigured = !!process.env.RESEND_API_KEY;

  if (emailConfigured) {
    try {
      await sendPortalInvite({ email: normalizedEmail, name: fullName, inviteLink });
    } catch (emailErr) {
      console.error('[POST /api/clients] Email send failed:', emailErr);
    }
  }

  return NextResponse.json(
    {
      success: true,
      data: { ...profile, conversation_count: 0 },
      ...(!emailConfigured && inviteLink && { inviteLink }),
    },
    { status: 201 }
  );
}
