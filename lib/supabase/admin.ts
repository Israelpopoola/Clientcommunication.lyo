import { createClient, SupabaseClient } from '@supabase/supabase-js';

let _client: SupabaseClient | null = null;

export function getAdminClient(): SupabaseClient {
  if (_client) return _client;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Missing Supabase env vars');
  _client = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  return _client;
}

export const supabaseAdmin = {
  from: (table: string) => getAdminClient().from(table),
  rpc: (fn: string, args?: any) => getAdminClient().rpc(fn, args),
  storage: { get from() { return getAdminClient().storage.from.bind(getAdminClient().storage); } },
  auth: { get getUser() { return getAdminClient().auth.getUser.bind(getAdminClient().auth); } },
} as unknown as SupabaseClient;
