import { NextResponse, after } from 'next/server';
import { createClient } from '@/lib/supabase-server';
import { getSessionUser } from '@/lib/sessionUser';
import { tryCreateAdminClient } from '@/lib/supabase-admin';
import { recordMasteryEvents } from '@/lib/mastery/record';
import { awardXp, utcDay } from '@/lib/gamification/award';
import { outcomeFromReviewQuality } from '@/lib/mastery';
import { hasCloze } from '@/lib/cloze';
import { updateSpacedRepetition, type CardSRState } from '@/lib/spacedRepetition';
import { readJsonObject } from '@/lib/requestBody';

/**
 * Grade one flashcard and record it as Learning Spine evidence.
 *
 * Reviews used to be a direct client-side UPDATE on `flashcards`. They have to
 * come through the server now because `mastery_events` has no client write
 * policy -- mastery drives predicted grades and the planner, so a student able
 * to insert their own evidence could forge both.
 *
 * The security property this route exists to hold: the client sends only which
 * card and which button. The subtopic is read from the database, and the
 * outcome is derived here. Neither is accepted from the request, so the worst a
 * tampered request can do is claim a review that did happen went better than it
 * did -- exactly the leverage the old client-side UPDATE already gave.
 */

type ReviewPayload = { cardId?: unknown; quality?: unknown };

type CardRow = CardSRState & {
  id: string;
  deck_id: string;
  front: string | null;
  subtopic_id: string | null;
  flashcard_decks: { user_id: string } | null;
};

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await getSessionUser(supabase);
    if (authError || !authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const read = await readJsonObject(request);
    if (read.error) return read.error;
    const body = read.body as ReviewPayload;
    const cardId = typeof body.cardId === 'string' ? body.cardId : '';
    const quality = typeof body.quality === 'number' ? Math.trunc(body.quality) : NaN;

    if (!cardId) return NextResponse.json({ error: 'cardId is required.' }, { status: 400 });
    if (!Number.isFinite(quality) || quality < 0 || quality > 3) {
      return NextResponse.json({ error: 'quality must be 0-3.' }, { status: 400 });
    }

    const { data: cardData, error: cardError } = await supabase
      .from('flashcards')
      .select(
        'id, deck_id, front, subtopic_id, ease_factor, interval_days, repetition_count, consecutive_correct, last_studied_at, next_review_date, times_studied, times_correct, flashcard_decks!inner(user_id)'
      )
      .eq('id', cardId)
      .maybeSingle();

    if (cardError || !cardData) return NextResponse.json({ error: 'Card not found.' }, { status: 404 });
    const card = cardData as unknown as CardRow;

    // Checked explicitly rather than leaning on RLS: the SELECT policy also
    // exposes public decks, so passing the read is not proof of ownership.
    if (card.flashcard_decks?.user_id !== authData.user.id) {
      return NextResponse.json({ error: 'Card not found.' }, { status: 404 });
    }

    const update = updateSpacedRepetition(card, quality);

    // Written with the caller's client so the existing owner policy still
    // governs the card itself; only the spine needs the service role.
    const { error: updateError } = await supabase.from('flashcards').update(update).eq('id', cardId);
    if (updateError) {
      // Logged: this failed silently for every learning-step review while interval_days
      // was an integer column (fixed in 20261220200400).
      console.error('[flashcards/review] update failed', updateError);
      return NextResponse.json({ error: 'Failed to save your review.' }, { status: 500 });
    }

    // A cloze card is the same card reviewed with its deletions masked, so it
    // comes through this route too. Recording it as its own source keeps
    // gap-filling separable from front/back recall in analytics; the two carry
    // the same EVIDENCE_WEIGHTS, so the belief maths is unaffected either way.
    const source = hasCloze(card.front ?? '') ? 'cloze' : 'flashcard';
    const spineClient = tryCreateAdminClient();

    // Once per card per UTC day, or re-rating one card would be an XP tap.
    const xp = await awardXp(spineClient, authData.user.id, {
      source,
      score: outcomeFromReviewQuality(quality),
      awardKey: `flashcard:${cardId}:${utcDay()}`,
    });

    if (card.subtopic_id) {
      if (spineClient) {
        const userId = authData.user.id;
        const subtopicId = card.subtopic_id;
        after(async () => {
          // Once per card per UTC day, as with XP: re-rating one card in a loop (or a card
          // whose subtopic_id the student set by hand) would otherwise write a burst of
          // evidence that swamps everything else known about the subtopic.
          const { count } = await spineClient
            .from('mastery_events')
            .select('id', { count: 'exact', head: true })
            .eq('user_id', userId)
            .eq('source_id', cardId)
            .gte('created_at', `${utcDay()}T00:00:00Z`);
          if (count) return;
          const result = await recordMasteryEvents(spineClient, userId, [
            {
              subtopicId,
              outcome: outcomeFromReviewQuality(quality),
              source,
              sourceId: cardId,
            },
          ]);
          for (const error of result.errors) console.error(`[spine] ${error}`);
        });
      }
    }

    return NextResponse.json({ success: true, update, xp });
  } catch {
    return NextResponse.json({ error: 'Failed to save your review.' }, { status: 500 });
  }
}
