/**
 * lib/config.ts — app-wide settings derived from env vars, with dev-friendly defaults.
 */

/** Public base URL of the deployed app, without a trailing slash. */
export const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');

/** "From" address for transactional email (must be a domain verified in Resend). */
export const EMAIL_FROM = process.env.EMAIL_FROM || 'Lyō CC <onboarding@resend.dev>';
