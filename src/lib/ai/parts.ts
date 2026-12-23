/**
 * Sizes for splitting `count` items into the fewest parts of at most `maxPerPart`, as even as
 * possible, larger parts first: (10, 4) -> [4, 3, 3]. Question generation (sets over 10) and
 * marking request the parts at once, because a model's time grows with the length of its reply.
 */
export const evenParts = (count: number, maxPerPart: number): number[] => {
  const parts = Math.max(1, Math.ceil(count / maxPerPart));
  return Array.from({ length: parts }, (_, i) => Math.floor(count / parts) + (i < count % parts ? 1 : 0));
};

/**
 * The part size to use: `size`, or no limit -- one request, as before parts existed -- when
 * AI_PARALLEL_PARTS=off. For a provider that throttles parallel calls, and for timing the
 * two against each other on one build.
 */
export const partSize = (size: number) =>
  process.env.AI_PARALLEL_PARTS?.trim().toLowerCase() === 'off' ? Number.POSITIVE_INFINITY : size;

/** A text's content words: longer than three letters, or holding a digit, so that "a cell
 *  20 µm long" and "a cell 40 µm long" stay apart. */
const contentWords = (text: string) =>
  new Set(text.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((word) => word.length > 3 || /\d/.test(word)));

/**
 * The share of content words two items must have in common to count as one item said twice.
 * On the production model, parts of one set repeated a question in other words at 0.79 and
 * 0.86, while the closest distinct questions -- "...in human muscle cells" against "...in
 * yeast cells" -- reached 0.67 (all 1,410 pairs of twelve sets, 21 December 2026).
 */
const NEAR_REPEAT = 0.75;

export const isNearRepeat = (a: string, b: string) => {
  const x = contentWords(a);
  const y = contentWords(b);
  const shared = [...x].filter((word) => y.has(word)).length;
  return shared / Math.max(1, new Set([...x, ...y]).size) >= NEAR_REPEAT;
};

/**
 * Each part's items, less any that repeat an item of an earlier part. Parts cannot see each
 * other, so one may write another's question in other words; the caller's backfill replaces
 * what is dropped. Items within one part are left alone: one request sees all of them.
 */
export const dropCrossPartRepeats = <T>(parts: T[][], textOf: (item: T) => string): T[][] => {
  const earlier: string[] = [];
  return parts.map((items) => {
    const kept = items.filter((item) => !earlier.some((seen) => isNearRepeat(seen, textOf(item))));
    earlier.push(...kept.map(textOf));
    return kept;
  });
};

/**
 * Each request's topics when a set with no topic mixes a shuffled pool of the course's topics
 * over requests of `sizes` questions. `oneEach`: one topic per question, in order, going round
 * the pool again once it runs out. Otherwise (a paper is chosen, so the model must skip topics
 * not on it) each request gets its own share of the pool to choose from.
 */
export const shareTopics = (pool: string[], sizes: number[], oneEach: boolean): string[][] => {
  if (oneEach) {
    let at = 0;
    return sizes.map((size) => Array.from({ length: size }, () => pool[at++ % pool.length]));
  }
  return sizes.map((_, i) => {
    const share = pool.slice(Math.floor((i * pool.length) / sizes.length), Math.floor(((i + 1) * pool.length) / sizes.length));
    return share.length > 0 ? share : pool;
  });
};

/** What a request writing one part is told, so parts written at once do not overlap. */
export const partInstruction = (part: { index: number; of: number; total: number }, size: number) =>
  `This request is part ${part.index + 1} of ${part.of} of one ${part.total}-question set, written at the same time ` +
  `by examiners who cannot see each other's work. So that no two parts overlap, divide the content in scope above into ` +
  `${part.of} consecutive slices in specification order and write your ${size} question(s) only on slice ${part.index + 1}.`;
