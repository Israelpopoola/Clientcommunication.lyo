/**
 * lib/utils/auth.ts
 *
 * Authentication and authorization helpers for API routes.
 * Provides role guards and firm-context resolution.
 */

import { NextRequest, NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabase/client';
import { supabaseAdmin } from '@/lib/supabase/admin';
import type { Profile, UserRole } from '@/types';

// ---- Types ------------------------------------------------

export interface AuthContext {
  userId: string;
  profile: Profile;
  firmId: string | null;
}

// ---- Core auth resolution ---------------------------------

/**
 * Resolves the authenticated user and their profile from a request.
 * Returns null if unauthenticated or profile not found.
 */
export async function resolveAuth(request: NextRequest): Promise<AuthContext | null> {
  const client = createServerClient(request);

  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser();

  if (authError || !user) return null;

  // Fetch profile (using admin to avoid RLS complications on server)
  const { data: profile, error: profileError } = await supabaseAdmin
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (profileError || !profile) return null;

  return {
    userId: user.id,
    profile,
    firmId: profile.firm_id,
  };
}

// ---- Guard helpers ----------------------------------------

/**
 * Ensures the request is from an authenticated user.
 * Returns 401 response if not authenticated.
 */
export async function requireAuth(
  request: NextRequest
): Promise<{ ctx: AuthContext } | { response: NextResponse }> {
  const ctx = await resolveAuth(request);
  if (!ctx) {
    return {
      response: NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401 }
      ),
    };
  }
  return { ctx };
}

/**
 * Ensures the request is from a firm_user with a valid firm_id.
 * Returns 403 response if the role check fails.
 */
export async function requireFirmUser(
  request: NextRequest
): Promise<{ ctx: AuthContext & { firmId: string } } | { response: NextResponse }> {
  const result = await requireAuth(request);
  if ('response' in result) return result;

  const { ctx } = result;

  if (ctx.profile.role !== 'firm_user' || !ctx.firmId) {
    return {
      response: NextResponse.json(
        { success: false, error: 'Forbidden: firm_user role required' },
        { status: 403 }
      ),
    };
  }

  return { ctx: { ...ctx, firmId: ctx.firmId } };
}

/**
 * Ensures the request matches one of the allowed roles.
 */
export async function requireRole(
  request: NextRequest,
  roles: UserRole[]
): Promise<{ ctx: AuthContext } | { response: NextResponse }> {
  const result = await requireAuth(request);
  if ('response' in result) return result;

  const { ctx } = result;

  if (!roles.includes(ctx.profile.role)) {
    return {
      response: NextResponse.json(
        { success: false, error: `Forbidden: requires role ${roles.join(' or ')}` },
        { status: 403 }
      ),
    };
  }

  return { ctx };
}

// ---- Utility ----------------------------------------------

/**
 * Checks that a conversation belongs to the given firm.
 * Used to prevent cross-firm data access.
 */
export async function verifyConversationBelongsToFirm(
  conversationId: string,
  firmId: string
): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from('conversations')
    .select('id')
    .eq('id', conversationId)
    .eq('firm_id', firmId)
    .single();

  return !!data;
}

/**
 * Checks that a conversation belongs to the given client.
 */
export async function verifyConversationBelongsToClient(
  conversationId: string,
  clientId: string
): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from('conversations')
    .select('id')
    .eq('id', conversationId)
    .eq('client_id', clientId)
    .single();

  return !!data;
}
