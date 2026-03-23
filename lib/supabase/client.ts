import { createClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;

export function createServerClient(request: NextRequest) {
  // Prefer httpOnly cookie; fall back to Authorization header for internal/webhook callers
  const cookieToken = request.cookies.get('cc_token')?.value;
  const authHeader = request.headers.get('Authorization') ?? '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  const token = cookieToken || bearerToken;

  return createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function getAuthenticatedUser(request: NextRequest) {
  const client = createServerClient(request);
  const { data: { user }, error } = await client.auth.getUser();
  if (error || !user) return null;
  return user;
}
