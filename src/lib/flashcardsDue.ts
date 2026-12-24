/**
 * One definition of "a card is due", and one cap on how many a single Daily
 * Review session will carry.
 *
 * The predicate was previously written out five times -- the dashboard banner,
 * the Daily Review summary, the Daily Review queue, the study-sessions deck
 * tiles and the two flashcard list pages -- and one of those copies disagreed
 * with the rest about unparseable dates. More importantly the cap lived next to
 * the queue only, so the counters advertised a number the session could not
 * deliver: sixteen cards due produced "Item 1 of 15".
 */

/** A session is a session, not an inbox. A bigger backlog is taken this many at a time. */
export const MAX_DAILY_REVIEW_FLASHCARDS = 15;

/** Up to this many are done in one go, rather than leaving a handful behind. */
export const WHOLE_BACKLOG_LIMIT = 20;

/** How many of `due` cards one Daily Review session carries. */
export const sessionCardCount = (due: number): number =>
  due <= WHOLE_BACKLOG_LIMIT ? due : MAX_DAILY_REVIEW_FLASHCARDS;

export type DueCard = { next_review_date?: string | null };

/**
 * No date, or a date we cannot parse, counts as due.
 *
 * A card with nothing scheduled has never been reviewed, and one with a corrupt
 * timestamp is better shown than silently withheld forever.
 */
export const isCardDue = (nextReviewDate: string | null | undefined, now: Date): boolean => {
  if (!nextReviewDate) return true;
  const nextReview = new Date(nextReviewDate);
  return Number.isNaN(nextReview.getTime()) || nextReview <= now;
};

/** Every due card. Uncapped -- this is the honest "how much is waiting" number. */
export const countDueCards = <T extends DueCard>(cards: readonly T[], now: Date): number =>
  cards.reduce((total, card) => (isCardDue(card.next_review_date, now) ? total + 1 : total), 0);

/** The due cards one session will actually carry. */
export const selectDueCards = <T extends DueCard>(
  cards: readonly T[],
  now: Date
): T[] => {
  const due = cards.filter((card) => isCardDue(card.next_review_date, now));
  return due.slice(0, sessionCardCount(due.length));
};

/**
 * Share one session's minutes between its decks, by cards reviewed.
 *
 * Whole minutes that always add up to `total`: each boundary is rounded, not
 * each share, so rounding never adds or loses a minute.
 */
export const splitMinutes = (total: number, cardCounts: readonly number[]): number[] => {
  const cards = cardCounts.reduce((sum, count) => sum + count, 0);
  let seen = 0;
  let given = 0;
  return cardCounts.map((count) => {
    seen += count;
    const upTo = cards > 0 ? Math.round((total * seen) / cards) : 0;
    const share = upTo - given;
    given = upTo;
    return share;
  });
};
