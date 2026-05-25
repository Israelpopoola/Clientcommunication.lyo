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
      headers: { Authorization: `Bearer ${apiKey}`, Version: GHL_API_VERSION },
    });
    if (!res.ok) { console.warn(`[ghl] Contacts API ${res.status} for contact ${contactId}`); return null; }
    const data = await res.json();
    const contact = data.contact ?? data;
    return {
      full_name: [contact.firstName ?? '', contact.lastName ?? ''].filter(Boolean).join(' ') || null,
      email: contact.email ?? null,
    };
  } catch (err) {
    console.warn('[ghl] fetchGhlContact error:', err);
    return null;
  }
}

// ---- Fetch GHL conversation for a contact -----------------------

async function fetchGhlConversation(contactId: string, locationId: string): Promise<{ id: string; type: string } | null> {
  const apiKey = process.env.GHL_API_KEY;
  if (!apiKey || !contactId) return null;
  try {
    const res = await fetch(
      `${GHL_API_BASE}/conversations/search?contactId=${contactId}&locationId=${locationId}&sort=lastMessageDate&sortDirection=desc`,
      { headers: { Authorization: `Bearer ${apiKey}`, Version: GHL_API_VERSION } }
    );
    if (!res.ok) return null;
    const data = await res.json();
    const conv = data.conversations?.[0];
    if (!conv) return null;
    console.log('[ghl] conversation type raw:', conv.type, conv.channel);
    // Map GHL conversation type to valid send message type
    const typeMap: Record<string, string> = {
      '1': 'SMS', 'SMS': 'SMS', 'TYPE_PHONE': 'SMS',
      '2': 'Email', 'Email': 'Email', 'TYPE_EMAIL': 'Email',
      '3': 'Call', 'Call': 'Call',
      '4': 'WhatsApp', 'WhatsApp': 'WhatsApp',
      '5': 'GMB', 'GMB': 'GMB',
      '6': 'IG', 'IG': 'IG',
      '7': 'FB', 'FB': 'FB',
      '8': 'Custom', 'Custom': 'Custom',
    };
    const resolvedType = typeMap[String(conv.type)] ?? typeMap[String(conv.channel)] ?? 'SMS';
    return { id: conv.id, type: resolvedType };
  } catch {
    return null;
  }
}

// ---- Profile creation --------------------------------------------

async function createGhlProfile(
  phoneNumber: string,
  firmId: string,
  details: GhlContactDetails | null
): Promise<{ id: string; firm_id: string; full_name: string | null; role: string; email: string; leo_enabled: boolean } | null> {
  const email = details?.email ?? `ghl_${phoneNumber.replace(/\D/g, '')}@noreply.placeholder`;

  const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: details?.full_name ?? null, role: 'client' },
  });

  if (authError) {
    if (authError.code === 'email_exists') {
      // User already exists — return their profile directly from DB
      const { data: existingProfile } = await supabaseAdmin
        .from('profiles')
        .select('id, firm_id, full_name, role, email, leo_enabled')
        .eq('email', email)
        .maybeSingle();
      if (!existingProfile) { console.error('[ghl] email_exists but no profile found for:', email); return null; }
      return existingProfile;
    } else {
      console.error('[ghl] createUser failed:', authError);
      return null;
    }
  } else {
    if (!authData.user) return null;
  }

  const { data: profile, error: updateError } = await supabaseAdmin
    .from('profiles')
    .update({ phone_number: phoneNumber || null, phone_verified: !!phoneNumber, firm_id: firmId, full_name: details?.full_name ?? null })
    .eq('id', authData.user.id)
    .select('id, firm_id, full_name, role, email, leo_enabled')
    .single();

  if (updateError || !profile) { console.error('[ghl] Profile update failed:', updateError); return null; }
  return profile;
}

// ---- Main handler ------------------------------------------------

export async function POST(req: NextRequest) {
  const limited = await rateLimitStrict(req);
  if (limited) return limited;

  let parsed: any;
  try { parsed = await req.json(); }
  catch { return NextResponse.json({ received: true }); }

  // Support both GHL workflow trigger payloads and standard InboundMessage webhooks
  const isWorkflow = !parsed.type && (parsed.message?.body || parsed.contact_id);
  if (!isWorkflow && parsed.type !== 'InboundMessage') {
    console.log('[ghl] skipped — unrecognised type:', parsed.type);
    return NextResponse.json({ received: true });
  }

  // Normalise fields across both payload formats
  const locationId: string = parsed.location?.id ?? parsed.locationId ?? '';
  const contactId: string = parsed.contact_id ?? parsed.contactId ?? '';
  const messageBody: string = (parsed.message?.body ?? parsed.body ?? '').trim();
  const phoneNumber: string = parsed.phone ?? '';
  const email: string = parsed.email ?? '';
  let ghlConversationId: string = parsed.conversationId ?? '';
  // messageType from native webhook tells us the channel directly
  const inboundMessageType: string = parsed.messageType ?? parsed.type === 'InboundMessage' ? (parsed.messageType ?? '') : '';

  console.log('[ghl] payload fields — type:', parsed.type, 'messageType:', parsed.messageType, 'phone:', phoneNumber, 'email:', email, 'convId:', ghlConversationId);

  if (!locationId || !messageBody) {
    console.log('[ghl] skipped — missing locationId or messageBody');
    return NextResponse.json({ received: true });
  }

  // Look up firm by ghl_location_id
  const { data: firm } = await supabaseAdmin
    .from('firms')
    .select('*')
    .eq('ghl_location_id', locationId)
    .maybeSingle();

  if (!firm) {
    console.warn('[ghl] No firm found for locationId:', locationId);
    return NextResponse.json({ received: true });
  }

  // Look up profile — by phone first, then by email
  let profile: any = null;

  if (phoneNumber) {
    const { data } = await supabaseAdmin
      .from('profiles')
      .select('id, firm_id, full_name, role, email, leo_enabled')
      .eq('phone_number', phoneNumber)
      .eq('role', 'client')
      .eq('firm_id', firm.id)
      .maybeSingle();
    profile = data;
  }

  if (!profile && email) {
    const { data } = await supabaseAdmin
      .from('profiles')
      .select('id, firm_id, full_name, role, email, leo_enabled')
      .eq('email', email)
      .eq('role', 'client')
      .eq('firm_id', firm.id)
      .maybeSingle();
    profile = data;
  }

  // Auto-create profile for unknown contacts
  if (!profile) {
    const details = contactId ? await fetchGhlContact(contactId) : { full_name: null, email: email || null };
    profile = await createGhlProfile(phoneNumber, firm.id, details);
    if (!profile) {
      console.error('[ghl] Could not create profile for contact:', contactId || email);
      return NextResponse.json({ received: true });
    }
  }

  // Determine reply channel — native webhook has messageType, workflow payloads don't
  let ghlConversationType: string;
  if (inboundMessageType) {
    // Native webhook tells us directly
    ghlConversationType = inboundMessageType;
  } else if (phoneNumber) {
    ghlConversationType = 'SMS';
  } else {
    ghlConversationType = 'Email';
  }

  // Fetch GHL conversation ID if not provided (workflow payloads omit it)
  if (!ghlConversationId && contactId) {
    const conv = await fetchGhlConversation(contactId, locationId);
    if (conv) { ghlConversationId = conv.id; }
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
      .insert({ firm_id: profile.firm_id, client_id: profile.id, subject: messageBody.slice(0, 80), status: 'active', channel: 'ghl' })
      .select()
      .single();
    conversation = newConv;
  }

  if (!conversation) {
    if (ghlConversationId || contactId) {
      await sendGhlMessage({ conversationId: ghlConversationId || undefined, contactId: contactId || undefined, message: GHL_ESCALATION_REPLY })
        .catch(err => console.error('[ghl] send error reply failed:', err));
    }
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
    } else {
      replyText = aiResult.content;
    }
  } catch (err) {
    console.error('[ghl] Pipeline error:', err);
  }

  if (ghlConversationId || contactId) {
    await sendGhlMessage({
      conversationId: ghlConversationId || undefined,
      contactId: contactId || undefined,
      type: ghlConversationType,
      message: replyText,
    }).catch(err => console.error('[ghl] Send reply failed:', err));
  } else {
    console.warn('[ghl] No conversationId or contactId — reply not sent:', replyText.slice(0, 80));
  }

  return NextResponse.json({ received: true });
}
