import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * The signed-in user behind an API request, read from the session JWT.
 *
 * getClaims() checks the token's signature locally against the project's signing keys,
 * which auth-js caches per server instance for ten minutes. getUser() asked the Auth server
 * instead: a 75-90 ms round trip on every request, measured 2026-12-20. The trade-off is the
 * one src/proxy.ts already makes: a token revoked by signing out stays usable until it
 * expires (an hour at most), as it already is for every PostgREST query these routes make
 * with it. A symmetric-signed project falls back to getUser() inside getClaims().
 *
 * Returns getUser()'s shape -- the same discriminated union, so checking `error` narrows
 * `data.user` -- and call sites keep `authData.user.id`. Use getUser() where the Auth
 * server's current record matters, e.g. the address an email is sent to.
 */
export type SessionUserResult =
  | { data: { user: { id: string } }; error: null }
  | { data: { user: null }; error: { message: string } };

export async function getSessionUser(supabase: Pick<SupabaseClient, 'auth'>): Promise<SessionUserResult> {
  const { data, error } = await supabase.auth.getClaims();
  const id = typeof data?.claims?.sub === 'string' ? data.claims.sub : '';
  if (id) return { data: { user: { id } }, error: null };
  return { data: { user: null }, error: error ?? { message: 'Auth session missing!' } };
}
