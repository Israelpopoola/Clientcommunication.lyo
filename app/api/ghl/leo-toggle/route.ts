import { NextRequest, NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { requireWebhookSecret } from '@/lib/utils/webhook-auth';
import { GHL_API_BASE, GHL_API_VERSION } from '@/lib/messaging/ghl';

// Normalise all the formats GHL custom fields can send for a Yes/No field.
// Handles: "Yes"/"No", "yes"/"no", true/false, 1/0, "true"/"false", "1"/"0"
function parseLeoValue(raw: unknown): boolean | null {
  if (typeof raw === 'boolean') return raw;
  if (typeof raw === 'number') return raw !== 0;
  if (typeof raw === 'string') {
    const v = raw.trim().toLowerCase();
    if (v === 'yes' || v === 'true' || v === '1') return true;
    if (v === 'no'  || v === 'false' || v === '0') return false;
  }
  return null;
}

interface GhlContactDetails {
  phone: string | null;
  email: string | null;
}

async function fetchGhlContactDetails(contactId: string): Promise<GhlContactDetails | null> {
  const apiKey = process.env.GHL_API_KEY;
  if (!apiKey || !contactId) return null;
  try {
    const res = await fetch(`${GHL_API_BASE}/contacts/${encodeURIComponent(contactId)}`, {
      headers: { Authorization: `Bearer ${apiKey}`, Version: GHL_API_VERSION },
    });
    if (!res.ok) {
      console.warn(`[ghl/leo-toggle] Contacts API ${res.status} for ${contactId}`);
      return null;
    }
    const data = await res.json();
    const c = data.contact ?? data;
    return {
      phone: c.phone ?? c.phoneNumber ?? null,
      email: c.email ?? null,
    };
  } catch (err) {
    console.warn('[ghl/leo-toggle] fetchGhlContactDetails error:', err);
    return null;
  }
}

export async function POST(req: NextRequest) {
  // GHL workflow webhooks: add header `x-webhook-secret: $GHL_WEBHOOK_SECRET`
  const unauthorized = requireWebhookSecret(req, 'GHL_WEBHOOK_SECRET');
  if (unauthorized) return unauthorized;

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return NextResponse.json({ received: true }); }

  // Support both GHL payload shapes:
  //   Workflow trigger: { contact_id, locationId, leo_enabled, phone, email }
  //   Some variants:   { contactId, location: { id }, customData: { leo_enabled } }
  const locationId: string =
    (body.locationId as string) ??
    ((body.location as Record<string, unknown>)?.id as string) ??
    '';

  const contactId: string =
    (body.contact_id as string) ??
    (body.contactId as string) ??
    '';

  // The raw Leo value — check top-level first, then nested objects
  const rawLeo: unknown =
    body.leo_enabled ??
    (body.customData as Record<string, unknown>)?.leo_enabled ??
    (body.customFields as Record<string, unknown>)?.leo_enabled ??
    undefined;

  const leoEnabled = parseLeoValue(rawLeo);

  if (!locationId || leoEnabled === null) {
    console.log('[ghl/leo-toggle] skipped — missing locationId or unparseable leo_enabled:', { locationId, rawLeo });
    return NextResponse.json({ received: true });
  }

  // Look up the firm by GHL location ID
  const { data: firm } = await supabaseAdmin
    .from('firms')
    .select('id')
    .eq('ghl_location_id', locationId)
    .maybeSingle();

  if (!firm) {
    console.warn('[ghl/leo-toggle] No firm for locationId:', locationId);
    return NextResponse.json({ received: true });
  }

  // Get phone/email from payload; fall back to GHL API if both absent
  let phone: string = (body.phone as string) ?? '';
  let email: string = (body.email as string) ?? '';

  if (!phone && !email && contactId) {
    const details = await fetchGhlContactDetails(contactId);
    if (details) {
      phone = details.phone ?? '';
      email = details.email ?? '';
    }
  }

  if (!phone && !email) {
    console.warn('[ghl/leo-toggle] No phone or email to look up profile for contact:', contactId);
    return NextResponse.json({ received: true });
  }

  // Look up profile — by phone first, then email
  let profileId: string | null = null;

  if (phone) {
    const { data } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('phone_number', phone)
      .eq('role', 'client')
      .eq('firm_id', firm.id)
      .maybeSingle();
    if (data) profileId = data.id;
  }

  if (!profileId && email) {
    const { data } = await supabaseAdmin
      .from('profiles')
      .select('id')
      .eq('email', email)
      .eq('role', 'client')
      .eq('firm_id', firm.id)
      .maybeSingle();
    if (data) profileId = data.id;
  }

  if (!profileId) {
    console.warn('[ghl/leo-toggle] Profile not found for contact', contactId || '(no contactId)', 'in firm', firm.id);
    return NextResponse.json({ received: true });
  }

  const { error } = await supabaseAdmin
    .from('profiles')
    .update({ leo_enabled: leoEnabled })
    .eq('id', profileId);

  if (error) {
    console.error('[ghl/leo-toggle] Update failed:', error.message);
  } else {
    console.log('[ghl/leo-toggle] Updated profile', profileId, '→ leo_enabled:', leoEnabled);
  }

  return NextResponse.json({ received: true });
}
