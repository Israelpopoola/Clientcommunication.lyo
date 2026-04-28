import SentDm from '@sentdm/sentdm';

/**
 * Singleton Sent.dm client.
 * Reads SENT_API_KEY from environment — set this in Vercel dashboard.
 */
export const sent = new SentDm({
  apiKey: process.env.SENT_API_KEY!,
});
