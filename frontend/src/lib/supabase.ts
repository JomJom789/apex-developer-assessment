import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AUTH_MODE, SUPABASE_ANON_KEY, SUPABASE_URL } from './config';

/**
 * Browser Supabase client — used ONLY for sign-in (Auth). All data goes through
 * the Apex API, which checks the session on every request. PKCE flow: OAuth and
 * password-reset links come back with a one-time `?code=` that is exchanged here.
 */
export const supabase: SupabaseClient | null =
  AUTH_MODE === 'supabase'
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      })
    : null;

/** Current access token (refreshed automatically by supabase-js), or null. */
export async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
