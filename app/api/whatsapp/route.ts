/**
 * app/api/whatsapp/route.ts
 *
 * Sent.dm webhook handler — replaces Twilio.
 * Supports WhatsApp and SMS inbound via Sent.dm's unified webhook.
 *
 * Linking flow for new numbers:
 *   1. Any message from unknown number → ask for email
 *   2. They send email → if it's a client, generate 6-digit code → store in DB → email it
 *      (reply is identical either way to avoid account enumeration)
 *   3. They reply with the 6-digit code → verify → link phone → confirmed
 *   4. All future messages → run through Leo as normal
 *
 * Inbound payload shape (Sent.dm `message.received` event):
 * {
 *   field: "message",
 *   sub_type: "message.received",
 *   payload: { from: "+1234567890", text: "...", channel: "whatsapp" | "sms", ... }
 * }
 */

import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { runAutomationPipeline } from '@/lib/automation/decision';
import { sendPortalInvite } from '@/lib/email/send-portal-invite';
import { sendVerificationCode } from '@/lib/email/send-verification-code';
import { requireWebhookSecret } from '@/lib/utils/webhook-auth';
import { randomInt } from 'crypto';
import { getSentClient } from '@/lib/sent';

// ---- Sent.dm reply helper --------------------------------

async function sentReply(to: string, message: string): Promise<void> {
  const client = getSentClient();
  if (!client || !process.env.SENT_TEMPLATE_ID) {
    console.warn('[whatsapp] Sent.dm not configured (SENT_API_KEY / SENT_TEMPLATE_ID missing) — skipping outbound message');
    return;
  }
  try {
    await client.messages.send({
      to: [to],
      template: {
        id: process.env.SENT_TEMPLATE_ID,
        name: 'leo_reply',
        parameters: { body: message },
      },
      channel: ['whatsapp'],
    });
  } catch (err) {
    console.error('[whatsapp] Failed to send Sent.dm message:', err);
  }
}

// ---- Generate 6-digit code --------------------------------

function generateCode(): string {
  // CSPRNG — Math.random() is predictable
  return randomInt(100000, 1000000).toString();
}

// ---- Main handler ----------------------------------------

export async function POST(req: NextRequest) {
  // Configure the Sent.dm webhook URL as /api/whatsapp?token=$SENT_WEBHOOK_SECRET
  // (or send header `x-webhook-secret`).
  const unauthorized = requireWebhookSecret(req, 'SENT_WEBHOOK_SECRET');
  if (unauthorized) return unauthorized;

  let parsed: any;
  try { parsed = await req.json(); }
  catch { return NextResponse.json({ error: 'Invalid JSON' }, { status: 400 }); }

  // Ignore non-message events (e.g. delivery status callbacks)
  if (parsed.field !== 'message' || parsed.sub_type !== 'message.received') {
    return NextResponse.json({ received: true });
  }

  const phoneNumber: string = parsed.payload?.from ?? '';
  const messageBody: string = parsed.payload?.text?.trim() ?? '';
  const channel: string = parsed.payload?.channel ?? 'whatsapp';

  if (!phoneNumber || !messageBody) {
    if (phoneNumber) {
      await sentReply(phoneNumber, 'Sorry, something went wrong. Please try again.');
    }
    return NextResponse.json({ received: true });
  }

  // ── Look up profile by phone number ───────────────────────
  const { data: profile } = await supabaseAdmin
    .from('profiles')
    .select('id, firm_id, full_name, role, email, leo_enabled')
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
        // One guess per code: burn every outstanding code for this number so a
        // 6-digit code can't be brute-forced. The user just requests a fresh one.
        await supabaseAdmin
          .from('whatsapp_verification_codes')
          .update({ used: true })
          .eq('phone_number', phoneNumber)
          .eq('used', false);

        await sentReply(
          phoneNumber,
          'That code is incorrect or has expired. Send your email address again to get a new one.'
        );
        return NextResponse.json({ received: true });
      }

      // Find profile by email
      const { data: profileByEmail } = await supabaseAdmin
        .from('profiles')
        .select('id, full_name')
        .eq('email', pending.email)
        .eq('role', 'client')
        .maybeSingle();

      if (!profileByEmail) {
        await sentReply(
          phoneNumber,
          'We could not find your account. Please contact your advisor directly.'
        );
        return NextResponse.json({ received: true });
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
      await sentReply(
        phoneNumber,
        `You're all set, ${firstName}! Your ${channel === 'whatsapp' ? 'WhatsApp' : 'number'} is now linked to your account.\n\nYou can message here any time and I'll help you directly.`
      );
      return NextResponse.json({ received: true });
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

      // Same reply whether or not the account exists, so this can't be used
      // to discover which email addresses are clients.
      if (profileByEmail) {
        // Generate code — expires in 10 minutes
        const code = generateCode();
        const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

        await supabaseAdmin.from('whatsapp_verification_codes').insert({
          phone_number: phoneNumber,
          email,
          code,
          expires_at: expiresAt,
        });

        // Email the code — wrapped so a failure never crashes the webhook
        try {
          await sendVerificationCode({ email, code });
        } catch (emailErr) {
          console.error('[whatsapp] Verification email failed:', emailErr);
        }
      }

      await sentReply(
        phoneNumber,
        `If ${email} matches a client account, we've sent it a 6-digit verification code.\n\nReply here with the code to link your account. It expires in 10 minutes.`
      );
      return NextResponse.json({ received: true });
    }

    // Unknown message from unlinked number
    await sentReply(
      phoneNumber,
      `Hi! I'm Leo, the AI assistant for your advisory firm.\n\nI don't recognise this number yet. Reply with the email address on your account and I'll send you a verification code to link your account.`
    );
    return NextResponse.json({ received: true });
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
        channel,
      })
      .select()
      .single();
    conversation = newConv;
  }

  if (!conversation) {
    await sentReply(phoneNumber, 'Sorry, we could not process your message. Please try again shortly.');
    return NextResponse.json({ received: true });
  }

  // Store client message
  await supabaseAdmin.from('messages').insert({
    conversation_id: conversation.id,
    sender_id: profile.id,
    sender_type: 'client',
    content: messageBody,
    status: 'sent',
    channel,
  });

  await supabaseAdmin
    .from('conversations')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', conversation.id);

  if (!profile.leo_enabled) {
    return NextResponse.json({ received: true });
  }

  // Load firm
  const { data: firm } = await supabaseAdmin
    .from('firms')
    .select('*')
    .eq('id', profile.firm_id)
    .single();

  if (!firm) {
    await sentReply(phoneNumber, 'Sorry, something went wrong. Your message has been received.');
    return NextResponse.json({ received: true });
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

    await supabaseAdmin.from('messages').insert({
      conversation_id: conversation.id,
      sender_type: 'ai',
      content: aiResult.content,
      status: 'sent',
      confidence_score: aiResult.confidenceScore,
      source_type: aiResult.sourceType,
      is_flagged: aiResult.flagged,
      flag_reason: aiResult.flagReason,
      channel,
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

  await sentReply(phoneNumber, aiReply);
  return NextResponse.json({ received: true });
}
