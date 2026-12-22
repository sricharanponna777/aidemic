import type { SupabaseClient } from '@supabase/supabase-js';

// Per-user daily request caps for each AI route, sized to the actual cost of
// a single call (generate-questions can trigger ~5 model calls + web search;
// generate-podcast fans out up to 14 TTS calls).
export const AI_DAILY_LIMITS = {
  generateQuestions: 30,
  generateFlashcards: 30,
  generateVideo: 30,
  generatePodcast: 5,
  markAnswers: 60,
  studyChat: 100,
  classSummary: 20,
  examCoach: 15,
  blurtReview: 20,
  transcribeScan: 30,
  resolveWeakSpot: 60,
} as const;

// What to do when the rate-limit RPC itself errors. Failing OPEN turns a database
// hiccup into an uncapped bill -- every AI route calls a paid provider, so an
// attacker who can make the RPC fail gets unlimited generations. Production
// therefore fails CLOSED by default; dev stays open so a local database without
// the RPC doesn't block every feature. AI_RATE_LIMIT_FAIL_CLOSED overrides both.
const failClosed = (): boolean => {
  const configured = process.env.AI_RATE_LIMIT_FAIL_CLOSED?.trim();
  if (configured) return configured === 'true';
  return process.env.NODE_ENV === 'production';
};

export type AiRoute = keyof typeof AI_DAILY_LIMITS;

/** Atomically increments today's counter for this route via the increment_ai_usage() RPC
 * and reports whether this request is still under the route's daily limit.
 *
 * The counter is per route (migration 20261220200300). It used to be one counter per user
 * per day compared against each route's own limit, so any five AI calls of any kind used
 * up the five podcasts a day. Call it after validating the request: a rejected request
 * must not cost a quota slot. */
export async function checkAiRateLimit(
  supabase: SupabaseClient,
  route: AiRoute
): Promise<{ allowed: boolean; currentCount: number }> {
  const { data, error } = await supabase.rpc('increment_ai_usage', { p_daily_limit: AI_DAILY_LIMITS[route], p_route: route });
  if (error || !data || data.length === 0) {
    console.error('[rateLimit] increment_ai_usage failed', error);
    return { allowed: !failClosed(), currentCount: 0 };
  }

  const row = data[0] as { allowed: boolean; current_count: number };
  return { allowed: row.allowed, currentCount: row.current_count };
}
