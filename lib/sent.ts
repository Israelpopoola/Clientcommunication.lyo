import SentDm from '@sentdm/sentdm';

let _client: SentDm | null = null;

/**
 * Returns the Sent.dm client, lazily initialised on first call.
 * Returns null if SENT_API_KEY is not set — safe at build time and
 * during deploys before the env var has been added to Vercel.
 */
export function getSentClient(): SentDm | null {
  if (!process.env.SENT_API_KEY) return null;
  if (!_client) {
    _client = new SentDm({ apiKey: process.env.SENT_API_KEY });
  }
  return _client;
}
