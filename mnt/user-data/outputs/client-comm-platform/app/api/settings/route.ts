/**
 * app/api/settings/route.ts
 *
 * GET   /api/settings  - Get firm settings
 * PATCH /api/settings  - Update firm settings (confidence threshold, approval mode, etc.)
 */

import { NextRequest, NextResponse } from 'next/server';
import { requireFirmUser } from '@/lib/utils/auth';
import { supabaseAdmin } from '@/lib/supabase/admin';

export async function GET(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  const { data, error } = await supabaseAdmin
    .from('firms')
    .select('*')
    .eq('id', ctx.firmId)
    .single();

  if (error || !data) {
    return NextResponse.json({ success: false, error: 'Firm not found' }, { status: 404 });
  }

  return NextResponse.json({ success: true, data });
}

export async function PATCH(request: NextRequest) {
  const result = await requireFirmUser(request);
  if ('response' in result) return result.response;
  const { ctx } = result;

  let body: Partial<{
    name: string;
    confidence_threshold: number;
    approval_mode: boolean;
    approval_window_secs: number;
    auto_send_enabled: boolean;
    avg_manual_response_mins: number;
  }>;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  // Validate ranges
  if (body.confidence_threshold !== undefined) {
    if (body.confidence_threshold < 0 || body.confidence_threshold > 1) {
      return NextResponse.json(
        { success: false, error: 'confidence_threshold must be between 0 and 1' },
        { status: 400 }
      );
    }
  }

  if (body.approval_window_secs !== undefined) {
    if (body.approval_window_secs < 10 || body.approval_window_secs > 300) {
      return NextResponse.json(
        { success: false, error: 'approval_window_secs must be between 10 and 300 seconds' },
        { status: 400 }
      );
    }
  }

  // Build safe update (only allow known fields)
  const allowedFields = [
    'name',
    'confidence_threshold',
    'approval_mode',
    'approval_window_secs',
    'auto_send_enabled',
    'avg_manual_response_mins',
  ] as const;

  const updates: Record<string, any> = {};
  for (const field of allowedFields) {
    if (body[field] !== undefined) {
      updates[field] = body[field];
    }
  }

  if (Object.keys(updates).length === 0) {
    return NextResponse.json({ success: false, error: 'No valid fields to update' }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from('firms')
    .update(updates)
    .eq('id', ctx.firmId)
    .select()
    .single();

  if (error) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, data });
}
