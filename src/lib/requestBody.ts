import { NextResponse } from 'next/server';

export type JsonObject = Record<string, unknown>;

/**
 * Reads a request body that must be a JSON object.
 *
 * Malformed JSON, `null`, an array or a bare value comes back as a ready 400 for the
 * caller to return. `await request.json()` on its own threw on the first, and handed
 * the others to destructuring that threw next -- both surfaced as 500s.
 */
export async function readJsonObject(
  request: Request
): Promise<{ body: JsonObject; error?: undefined } | { body?: undefined; error: NextResponse }> {
  let parsed: unknown;
  try {
    parsed = await request.json();
  } catch {
    return { error: NextResponse.json({ error: 'The request body must be valid JSON.' }, { status: 400 }) };
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { error: NextResponse.json({ error: 'The request body must be a JSON object.' }, { status: 400 }) };
  }
  return { body: parsed as JsonObject };
}
