/**
 * app/api/whatsapp/route.ts
 *
 * Twilio WhatsApp webhook with secure email verification for account linking.
 *
 * Linking flow for new numbers:
 *   1. Any message from unknown number → ask for email
 *   2. They send email → generate 6-digit code → store in DB → email it to them
 *   3. They reply with the 6-digit code → verify → link phone → confirmed
 *   4. All future messages → run through Leo as normal
 */

import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { runAutomationPipeline } from '@/lib/automation/decision';
import { sendPortalInvite } from '@/lib/email/send-portal-invite';
import { rateLimitStrict } from '@/lib/rate-limit';

// ---- Twilio reply helper ----------------------------------

function twimlReply(message: string): NextResponse {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Message>${message}</Message>
</Response>`;
  return new NextResponse(xml, {
    status: 200,
    headers: { 'Content-Type': 'text/xml' },
  });
}

// ---- Generate 6-digit code --------------------------------

function generateCode(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// ---- Main handler ----------------------------------------

export async function POST(req: NextRequest) {
  const limit = await rateLimitStrict(req);
  if (limit) return limit;

  const body = await req.text();
  const params = new URLSearchParams(body);

  const rawFrom = params.get('From') ?? '';
  const messageBody = params.get('Body')?.trim() ?? '';
  const phoneNumber = rawFrom.replace('whatsapp:', '');

  if (!phoneNumber || !messageBody) {
    return twimlReply('Sorry, something went wrong. Please try again.');
  }

  // ── Look up profile by phone number ───────────────────────
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('id, firm_id, full_name, role, email')
    .eq('phone_number', phoneNumber)
    .eq('role', 'client')
    .maybeSingle();

  // ── UNLINKED NUMBER ───────────────────────────────────────
  if (!profile) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const codeRegex = /^\d{6}$/;

    // They sent a 6-digit code — verify it
    if (codeRegex.test(messageBody)) {
      const { data: pending } = await supabaseAdmin
        .from('whatsapp_verification_codes')
        .select('*')
        .eq('phone_number', phoneNumber)
        .eq('code', messageBody)
        .eq('used', false)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!pending) {
        return twimlReply(
          'That code is incorrect or has expired. Send your email address again to get a new one.'
        );
      }

      // Find profile by email
      const { data: profileByEmail } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name')
        .eq('email', pending.email)
        .eq('role', 'client')
        .maybeSingle();

      if (!profileByEmail) {
        return twimlReply(
          'We could not find your account. Please contact your advisor directly.'
        );
      }

      // Link phone number
      await supabaseAdmin
        .from('profiles')
        .update({ phone_number: phoneNumber, phone_verified: true })
        .eq('id', profileByEmail.id);

      // Mark code used
      await supabaseAdmin
        .from('whatsapp_verification_codes')
        .update({ used: true })
        .eq('id', pending.id);

      // Fire-and-forget portal invite email
      sendPortalInvite({ email: pending.email, name: profileByEmail.full_name ?? '' })
        .catch(err => console.error('[whatsapp] Portal invite email failed:', err));

      const firstName = profileByEmail.full_name?.split(' ')[0] ?? 'there';
      return twimlReply(
        `You're all set, ${firstName}! Your WhatsApp is now linked to your account.\n\nYou can message here any time and I'll help you directly.`
      );
    }

    // They sent an email — generate and send a code
    if (emailRegex.test(messageBody)) {
      const email = messageBody.toLowerCase();

      // Check account exists
      const { data: profileByEmail } = await supabaseAdmin
        .from('profiles')
        .select('id')
        .eq('email', email)
        .eq('role', 'client')
        .maybeSingle();

      if (!profileByEmail) {
        return twimlReply(
          `We couldn't find an account with that email. Please check the address and try again, or contact your advisor.`
        );
      }

      // Generate code — expires in 10 minutes
      const code = generateCode();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      await supabaseAdmin.from('whatsapp_verification_codes').insert({
        phone_number: phoneNumber,
        email,
        code,
        expires_at: expiresAt,
      });

      // Attempt email — wrapped so a failure never crashes the webhook
      try {
        await supabaseAdmin.auth.admin.generateLink({
          type: 'magiclink',
          email,
          options: {
            data: { whatsapp_verification_code: code },
            redirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/portal`,
          },
        });
      } catch (emailErr) {
        console.error('[whatsapp] Email send failed:', emailErr);
      }

      console.log(`[whatsapp] Verification code for ${email}: ${code}`);

      return twimlReply(
        `We've sent a 6-digit verification code to ${email}.\n\nReply here with the code to link your WhatsApp. It expires in 10 minutes.`
      );
    }

    // Unknown message from unlinked number
    return twimlReply(
      `Hi! I'm Leo, the AI assistant for your advisory firm.\n\nI don't recognise this number yet. Reply with the email address on your account and I'll send you a verification code to link your WhatsApp.`
    );
  }

  // ── LINKED NUMBER — run AI pipeline ──────────────────────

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
        channel: 'whatsapp',
      })
      .select()
      .single();
    conversation = newConv;
  }

  if (!conversation) {
    return twimlReply('Sorry, we could not process your message. Please try again shortly.');
  }

  // Store client message
  await supabaseAdmin.from('messages').insert({
    conversation_id: conversation.id,
    sender_id: profile.id,
    sender_type: 'client',
    content: messageBody,
    status: 'sent',
    channel: 'whatsapp',
  });

  await supabaseAdmin
    .from('conversations')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', conversation.id);

  // Load firm
  const { data: firm } = await supabaseAdmin
    .from('firms')
    .select('*')
    .eq('id', profile.firm_id)
    .single();

  if (!firm) {
    return twimlReply('Sorry, something went wrong. Your message has been received.');
  }

  // Run AI pipeline
  let aiReply = '';

  try {
    const decision = await runAutomationPipeline({
      firmId: profile.firm_id,
      conversationId: conversation.id,
      clientMessage: messageBody,
      firm,
    });

    const aiResult = decision.aiResult;

    // On WhatsApp the reply is already sent to the client via TwiML.
    // Always store as 'sent' so it appears in the firm dashboard and
    // is included in conversation history for future messages.
    // We still flag it and update conversation status if needed.
    await supabaseAdmin.from('messages').insert({
      conversation_id: conversation.id,
      sender_type: 'ai',
      content: aiResult.content,
      status: 'sent',
      confidence_score: aiResult.confidenceScore,
      source_type: aiResult.sourceType,
      is_flagged: aiResult.flagged,
      flag_reason: aiResult.flagReason,
      channel: 'whatsapp',
    });

    if (decision.requiresEscalation) {
      await supabaseAdmin
        .from('conversations')
        .update({ status: 'pending_review', updated_at: new Date().toISOString() })
        .eq('id', conversation.id);
    }

    aiReply = aiResult.content;
  } catch (err) {
    console.error('[whatsapp] Pipeline error:', err);
    aiReply = 'Thank you for your message. A member of our team will be in touch shortly.';
  }

  return twimlReply(aiReply);
}
