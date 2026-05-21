import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { runAutomationPipeline } from '@/lib/automation/decision';
import { sendGhlMessage } from '@/lib/messaging/ghl';
import { rateLimitStrict } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

// GET — health check so the URL returns 200 in a browser
export async function GET() {
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  const limit = await rateLimitStrict(req);
  if (limit) return limit;

  let payload: any;
  try { payload = await req.json(); }
  catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }

  // Only handle inbound messages
  if (payload.type !== 'InboundMessage') {
    return NextResponse.json({ received: true });
  }

  const locationId: string = payload.locationId ?? '';
  const contactId: string  = payload.contactId  ?? '';
  const messageBody: string = (payload.message?.body ?? '').trim();
  const phoneNumber: string = payload.message?.from ?? '';

  if (!locationId || !contactId || !messageBody) {
    return NextResponse.json({ received: true });
  }

  // Look up firm by GHL location ID
  const { data: firm } = await supabaseAdmin
    .from('firms')
    .select('*')
    .eq('ghl_location_id', locationId)
    .maybeSingle();

  if (!firm) {
    console.warn(`[ghl] No firm found for locationId: ${locationId}`);
    return NextResponse.json({ received: true });
  }

  // Look up client by phone number within that firm
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('id, firm_id, full_name, role')
    .eq('phone_number', phoneNumber)
    .eq('firm_id', firm.id)
    .eq('role', 'client')
    .maybeSingle();

  if (!profile) {
    console.warn(`[ghl] No client profile for phone: ${phoneNumber} in firm: ${firm.id}`);
    await sendGhlMessage(
      contactId,
      "Hi! I don't recognise this number on your account. Please contact your advisor directly."
    );
    return NextResponse.json({ received: true });
  }

  // Find or create open conversation
  const { data: existing } = await supabaseAdmin
    .from('conversations')
    .select('*')
    .eq('client_id', profile.id)
    .eq('firm_id', firm.id)
    .not('status', 'eq', 'resolved')
    .order('updated_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  let conversation = existing;

  if (!conversation) {
    const { data: newConv } = await supabaseAdmin
      .from('conversations')
      .insert({
        firm_id: firm.id,
        client_id: profile.id,
        subject: messageBody.slice(0, 80),
        status: 'active',
        channel: 'sms',
      })
      .select()
      .single();
    conversation = newConv;
  }

  if (!conversation) {
    await sendGhlMessage(contactId, 'Sorry, we could not process your message. Please try again shortly.');
    return NextResponse.json({ received: true });
  }

  // Store client message
  await supabaseAdmin.from('messages').insert({
    conversation_id: conversation.id,
    sender_id: profile.id,
    sender_type: 'client',
    content: messageBody,
    status: 'sent',
    channel: 'sms',
  });

  await supabaseAdmin
    .from('conversations')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', conversation.id);

  // Run AI pipeline
  let aiReply = '';
  try {
    const decision = await runAutomationPipeline({
      firmId: firm.id,
      conversationId: conversation.id,
      clientMessage: messageBody,
      firm,
    });

    const aiResult = decision.aiResult;

    await supabaseAdmin.from('messages').insert({
      conversation_id: conversation.id,
      sender_type: 'ai',
      content: aiResult.content,
      status: 'sent',
      confidence_score: aiResult.confidenceScore,
      source_type: aiResult.sourceType,
      is_flagged: aiResult.flagged,
      flag_reason: aiResult.flagReason,
      channel: 'sms',
    });

    if (decision.requiresEscalation) {
      await supabaseAdmin
        .from('conversations')
        .update({ status: 'pending_review', updated_at: new Date().toISOString() })
        .eq('id', conversation.id);
    }

    aiReply = aiResult.content;
  } catch (err) {
    console.error('[ghl] Pipeline error:', err);
    aiReply = 'Thank you for your message. A member of our team will be in touch shortly.';
  }

  await sendGhlMessage(contactId, aiReply);
  return NextResponse.json({ received: true });
}
