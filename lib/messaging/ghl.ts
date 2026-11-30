import { escapeHtml } from '@/lib/utils/escape-html';

export const GHL_API_BASE = 'https://services.leadconnectorhq.com';
export const GHL_API_VERSION = '2021-07-28';

// AI output is untrusted: escape first so only our own tags reach the email body.
function markdownToHtml(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .split(/\n\n+/)
    .map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`)
    .join('\n');
}

export async function sendGhlMessage({
  conversationId,
  contactId,
  type = 'SMS',
  message,
  subject,
}: {
  conversationId?: string;
  contactId?: string;
  type?: string;
  message: string;
  subject?: string;
}): Promise<void> {
  const apiKey = process.env.GHL_API_KEY;
  if (!apiKey) {
    console.error('[ghl] GHL_API_KEY not configured — skipping outbound message');
    return;
  }

  const isEmail = type === 'Email';
  const emailSubject = subject ? `Re: ${subject}` : 'Re: Your message';
  const res = await fetch(`${GHL_API_BASE}/conversations/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Version: GHL_API_VERSION,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      type,
      ...(conversationId && { conversationId }),
      ...(contactId && { contactId }),
      message,
      ...(isEmail && {
        subject: emailSubject,
        html: markdownToHtml(message),
        emailReplyMode: 'reply',
      }),
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`[ghl] Send failed ${res.status}: ${text}`);
  }
}
