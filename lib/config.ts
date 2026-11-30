/**
 * lib/config.ts — app-wide settings derived from env vars, with dev-friendly defaults.
 */

/**
 * Public base URL of the deployed app, without a trailing slash.
 * On Vercel it falls back to the project's production domain, so a fresh
 * deploy produces correct email and redirect links without extra config.
 */
const vercelHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const APP_URL = (
  process.env.NEXT_PUBLIC_APP_URL ||
  (vercelHost ? `https://${vercelHost}` : 'http://localhost:3000')
).replace(/\/$/, '');

/** "From" address for transactional email (must be a domain verified in Resend). */
export const EMAIL_FROM = process.env.EMAIL_FROM || 'Lyō CC <onboarding@resend.dev>';
