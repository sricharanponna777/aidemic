import type { MasteryBand } from './mastery';
import type { SelfRating } from './mastery/fromSelfRating';

/**
 * Where a student stands on a specification, for the Topic Browser's tree.
 *
 * Two signals describe one subtopic: what the app measured (a mastery band) and
 * what the student said of themselves (red/amber/green). The tree needs one
 * answer per node, so measured evidence wins and a self-rating fills in only
 * where nothing has been measured. That ordering is deliberate: a student who
 * rates a subtopic green and then fails questions on it should see it go red,
 * not stay green because they once said so.
 */

export type PathState = 'strong' | 'shaky' | 'weak' | 'untouched';

export const PATH_STATES: PathState[] = ['strong', 'shaky', 'weak', 'untouched'];

export function pathState(band: MasteryBand, rating: SelfRating | null): PathState {
  switch (band) {
    case 'mastered':
    case 'secure':
      return 'strong';
    case 'developing':
      return 'shaky';
    case 'weak':
      return 'weak';
    default:
      // 'unknown' is "no evidence", not weakness, so it falls through to what the
      // student said, and to untouched when they have said nothing.
      if (rating === 'green') return 'strong';
      if (rating === 'amber') return 'shaky';
      if (rating === 'red') return 'weak';
      return 'untouched';
  }
}

/** `complete` once every subtopic is strong; `untouched` while none has any
 *  evidence or rating; `started` for everything between. */
export type TopicStatus = 'complete' | 'started' | 'untouched';

export interface TopicProgress {
  total: number;
  counts: Record<PathState, number>;
  status: TopicStatus;
}

export function summariseTopic(states: PathState[]): TopicProgress {
  const counts: Record<PathState, number> = { strong: 0, shaky: 0, weak: 0, untouched: 0 };
  for (const state of states) counts[state] += 1;

  const total = states.length;
  let status: TopicStatus = 'started';
  if (total === 0 || counts.untouched === total) status = 'untouched';
  else if (counts.strong === total) status = 'complete';

  return { total, counts, status };
}

/** The first topic, in specification order, that is not yet complete: where the
 *  student is on the path. -1 when every topic is complete (or there are none). */
export function nextTopicIndex(statuses: TopicStatus[]): number {
  return statuses.findIndex((status) => status !== 'complete');
}

const ATTENTION_ORDER: Record<PathState, number> = { weak: 0, shaky: 1, untouched: 2, strong: 3 };

/** Subtopics worth doing first, weakest before shaky before unseen. Stable, so
 *  ties keep specification order. Strong ones are left out. */
export function needsAttention<T extends { state: PathState }>(items: T[], limit: number): T[] {
  return items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.state !== 'strong')
    .sort((a, b) => ATTENTION_ORDER[a.item.state] - ATTENTION_ORDER[b.item.state] || a.index - b.index)
    .slice(0, limit)
    .map(({ item }) => item);
}
