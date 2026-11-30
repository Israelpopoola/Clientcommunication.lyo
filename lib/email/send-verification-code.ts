import { Resend } from 'resend';
import { EMAIL_FROM } from '@/lib/config';

/** Emails the 6-digit code a client uses to link a WhatsApp/SMS number to their account. */
export async function sendVerificationCode({ email, code }: { email: string; code: string }) {
  const resend = new Resend(process.env.RESEND_API_KEY);

  await resend.emails.send({
    from: EMAIL_FROM,
    to: email,
    subject: `Your verification code: ${code}`,
    text:
      `Your verification code is ${code}.\n\n` +
      `Reply with this code in WhatsApp to link your number to your client account. ` +
      `It expires in 10 minutes.\n\n` +
      `If you didn't request this, you can ignore this email — your account is unchanged.`,
  });
}
