const GHL_BASE = 'https://services.leadconnectorhq.com';

export async function sendGhlMessage(contactId: string, body: string): Promise<void> {
  const apiKey = process.env.GHL_API_KEY;
  if (!apiKey) {
    console.warn('[ghl] GHL_API_KEY not set — skipping outbound message');
    return;
  }

  try {
    const res = await fetch(`${GHL_BASE}/conversations/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        Version: '2021-04-15',
      },
      body: JSON.stringify({ type: 'SMS', contactId, message: body }),
    });

    if (!res.ok) {
      const text = await res.text();
      console.error(`[ghl] Send failed ${res.status}: ${text}`);
    }
  } catch (err) {
    console.error('[ghl] Send error:', err);
  }
}
