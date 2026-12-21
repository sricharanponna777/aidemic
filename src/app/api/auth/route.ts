import { NextResponse } from 'next/server';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getSupabaseEnv } from '@/lib/supabase-env';
import { checkIpRateLimit, getClientIp } from '@/lib/ipRateLimit';
import { readJsonObject } from '@/lib/requestBody';

/** The host the browser sent the request to: X-Forwarded-Host behind a proxy, else Host. */
const addressedHost = (request: Request) =>
  (request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? new URL(request.url).host)
    .split(',')[0]
    .trim()
    .toLowerCase();

/** '' for an opaque Origin (`null`) or anything else that is not a URL. */
const hostOf = (origin: string) => {
  try {
    return new URL(origin).host.toLowerCase();
  } catch {
    return '';
  }
};

export async function POST(request: Request) {
  try {
    // Coarse per-IP throttle so this session-setting endpoint can't be hammered.
    if (!(await checkIpRateLimit(`auth:${getClientIp(request)}`, 20, 60_000))) {
      return NextResponse.json({ error: 'Too many requests. Please slow down.' }, { status: 429 });
    }

    // This route sets the session cookies from whatever tokens it is given, so a page on
    // another site that posted a form here could sign the visitor into the poster's own
    // account (login CSRF). A cross-site form can only send text/plain and carries its
    // own Origin; this app's fetch sends JSON from its own origin. The Origin is compared
    // with the host the browser addressed -- the check Next applies to Server Actions --
    // not with request.url, which `next start` rebuilds from its own bind address.
    const origin = request.headers.get('origin');
    if (origin && hostOf(origin) !== addressedHost(request)) {
      return NextResponse.json({ error: 'Cross-site requests are not allowed.' }, { status: 403 });
    }
    if (!(request.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) {
      return NextResponse.json({ error: 'Expected a JSON request.' }, { status: 415 });
    }

    const read = await readJsonObject(request);
    if (read.error) return read.error;
    const { access_token, refresh_token } = read.body;

    if (typeof access_token !== 'string' || typeof refresh_token !== 'string' || !access_token || !refresh_token) {
      return NextResponse.json({ error: 'Missing tokens in request body' }, { status: 400 });
    }

    const { supabaseUrl, supabaseAnonKey } = getSupabaseEnv();

    const cookieStore = await cookies();
    const response = NextResponse.json({ success: true });

    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
        },
      },
    });

    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    if (error) {
      // Expired, revoked or forged tokens: the caller is not signed in, which is a 401,
      // and Supabase's own wording stays in the log.
      console.warn('[/api/auth] setSession refused', error.message);
      return NextResponse.json({ error: 'Your session could not be verified. Please sign in again.' }, { status: 401 });
    }

    return response;
  } catch (err) {
    console.error('[/api/auth] Error in /api/auth:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
