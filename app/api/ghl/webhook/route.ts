import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { runAutomationPipeline } from '@/lib/automation/decision';
import { rateLimitStrict } from '@/lib/rate-limit';
import { sendGhlMessage, GHL_API_BASE, GHL_API_VERSION } from '@/lib/messaging/ghl';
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
): Promise<{ id: string; firm_id: string; full_name: string | null; role: string; email: string; leo_enabled: boolean } | null> {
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
    .select('id, firm_id, full_name, role, email, leo_enabled')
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

  // TEMP DEBUG — remove after confirming payload shape
  console.log('[ghl] raw payload:', JSON.stringify(parsed));
  console.log('[ghl] GHL_LOCATION_ID env:', process.env.GHL_LOCATION_ID);

  // Only handle inbound messages — ignore delivery receipts and other events
  if (parsed.type !== 'InboundMessage') {
    console.log('[ghl] skipped — type:', parsed.type);
    return NextResponse.json({ received: true });
  }

  const locationId: string = parsed.locationId ?? '';
  const contactId: string = parsed.contactId ?? '';
  const ghlConversationId: string = parsed.conversationId ?? '';
  const phoneNumber: string = parsed.phone ?? '';
  const messageBody: string = (parsed.body ?? '').trim();

  // Security check: reject webhooks not matching our configured location
  if (!locationId || locationId !== process.env.GHL_LOCATION_ID) {
    console.log('[ghl] skipped — locationId mismatch:', locationId, '!==', process.env.GHL_LOCATION_ID);
    return NextResponse.json({ received: true });
  }

  if (!phoneNumber || !messageBody || !ghlConversationId) {
    console.log('[ghl] skipped — missing fields. phone:', phoneNumber, 'body:', messageBody, 'convId:', ghlConversationId);
    return NextResponse.json({ received: true });
  }

  // Look up firm by ghl_location_id
  const { data: firm } = await supabaseAdmin
    .from('firms')
    .select('*')
    .eq('ghl_location_id', locationId)
    .maybeSingle();

  if (!firm) {
    console.warn('[ghl] No firm found for location:', process.env.GHL_LOCATION_ID);
    return NextResponse.json({ received: true });
  }

  // Look up profile by phone number
  let { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('id, firm_id, full_name, role, email, leo_enabled')
    .eq('phone_number', phoneNumber)
    .eq('role', 'client')
    .eq('firm_id', firm.id)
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

  if (!profile.leo_enabled) {
    return NextResponse.json({ received: true });
  }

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
