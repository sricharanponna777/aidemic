import type { SupabaseClient } from '@supabase/supabase-js';
import { splitMinutes } from '@/lib/flashcardsDue';

/**
 * Records one review session in `study_sessions`, one row per deck.
 *
 * Saved after every graded card, not only at the end: a student who left partway
 * kept their grades but lost the session from their history, streak and study
 * time. Each deck's row has a fixed id, so saving again updates it. Saves run one
 * after another and each writes the latest counts, so an older one can never
 * overwrite a newer one, and a failed one is made good by the next.
 */
export function createStudySessionLog(db: SupabaseClient, userId: string, startedAt = new Date()) {
  const decks = new Map<string, { id: string; cards: number }>();
  let endedAt = startedAt;
  let lastSave: Promise<boolean> = Promise.resolve(true);

  const write = async (): Promise<boolean> => {
    if (decks.size === 0) return true;
    const entries = [...decks.entries()];
    const minutes = Math.max(1, Math.round((endedAt.getTime() - startedAt.getTime()) / 60000));
    // Every total sums the rows, so the decks share the session's minutes.
    const shares = splitMinutes(minutes, entries.map(([, deck]) => deck.cards));
    const { error } = await db.from('study_sessions').upsert(
      entries.map(([deckId, deck], index) => ({
        id: deck.id,
        user_id: userId,
        deck_id: deckId,
        started_at: startedAt.toISOString(),
        ended_at: endedAt.toISOString(),
        duration_minutes: shares[index],
        cards_studied: deck.cards,
      }))
    );
    if (error) console.error('Study session save failed', error.message);
    return !error;
  };

  const save = () => {
    endedAt = new Date();
    lastSave = lastSave.then(write);
    return lastSave;
  };

  return {
    /** Count one graded card and save in the background. */
    record(deckId: string) {
      const deck = decks.get(deckId) ?? { id: crypto.randomUUID(), cards: 0 };
      deck.cards += 1;
      decks.set(deckId, deck);
      void save();
    },
    cardsStudied: () => [...decks.values()].reduce((sum, deck) => sum + deck.cards, 0),
    /** Save the final time. False when the session could not be saved. */
    finish: save,
  };
}

export type StudySessionLog = ReturnType<typeof createStudySessionLog>;
