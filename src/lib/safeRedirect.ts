const BASE = 'https://aidemic.invalid';

/**
 * Where to send someone next, from a `next` parameter anyone can edit.
 *
 * A leading '/' is not enough: browsers resolve `//evil.com` and `/\evil.com` to another
 * host, and strip tabs and newlines before resolving. So the path is resolved against a
 * fixed origin and accepted only if it stays on that origin.
 */
export function safeNextPath(next: string | null | undefined, fallback = '/dashboard'): string {
  if (!next || !next.startsWith('/')) return fallback;
  try {
    const url = new URL(next, BASE);
    if (url.origin !== BASE) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}
