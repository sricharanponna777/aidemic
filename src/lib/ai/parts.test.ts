import { afterEach, describe, expect, it, vi } from 'vitest';
import { dropCrossPartRepeats, evenParts, isNearRepeat, partInstruction, partSize, shareTopics } from './parts';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('partSize', () => {
  it('is the given size unless AI_PARALLEL_PARTS is off, which means one part', () => {
    expect(evenParts(20, partSize(4))).toEqual([4, 4, 4, 4, 4]);
    vi.stubEnv('AI_PARALLEL_PARTS', ' OFF ');
    expect(evenParts(20, partSize(4))).toEqual([20]);
    expect(evenParts(0, partSize(4))).toEqual([0]);
  });
});

describe('evenParts', () => {
  it('uses the fewest parts of at most the given size, as evenly as possible', () => {
    expect(evenParts(1, 4)).toEqual([1]);
    expect(evenParts(4, 4)).toEqual([4]);
    expect(evenParts(5, 4)).toEqual([3, 2]);
    expect(evenParts(10, 4)).toEqual([4, 3, 3]);
    expect(evenParts(20, 4)).toEqual([4, 4, 4, 4, 4]);
    expect(evenParts(12, 8)).toEqual([6, 6]);
  });

  it('always adds up to the count', () => {
    for (let count = 0; count <= 45; count++) {
      expect(evenParts(count, 4).reduce((a, b) => a + b, 0)).toBe(count);
    }
  });
});

describe('isNearRepeat', () => {
  // Pairs the production model wrote on 21 December 2026.
  it('catches a question one part wrote in other words from another', () => {
    expect(isNearRepeat(
      'Explain why anaerobic respiration transfers much less energy per glucose molecule than aerobic respiration.',
      'Explain why anaerobic respiration in human muscle cells transfers much less energy per molecule of glucose than aerobic respiration.'
    )).toBe(true);
  });

  it('keeps distinct questions that share a stem, and ones that differ only in their numbers', () => {
    expect(isNearRepeat(
      'Write the word equation for anaerobic respiration in human muscle cells.',
      'Write the word equation for anaerobic respiration in yeast cells.'
    )).toBe(false);
    expect(isNearRepeat(
      'Write the balanced chemical symbol equation for photosynthesis.',
      'Write the balanced chemical symbol equation for aerobic respiration.'
    )).toBe(false);
    expect(isNearRepeat('A cell is 20 µm long in an image 4 mm long. Calculate the magnification.', 'A cell is 40 µm long in an image 6 mm long. Calculate the magnification.')).toBe(false);
  });
});

describe('dropCrossPartRepeats', () => {
  it('drops a later part\'s repeat of an earlier part, and leaves each part\'s own items alone', () => {
    const repeat = 'Explain why breathing rate stays high for several minutes after vigorous exercise ends.';
    const kept = dropCrossPartRepeats(
      [
        ['State the word equation for photosynthesis.', repeat],
        [`${repeat.replace('several', 'a few')}`, 'Describe how to measure the rate of photosynthesis in pondweed.'],
      ],
      (text) => text
    );
    expect(kept).toEqual([
      ['State the word equation for photosynthesis.', repeat],
      ['Describe how to measure the rate of photosynthesis in pondweed.'],
    ]);
  });
});

describe('shareTopics', () => {
  const pool = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];

  it('gives each question its own topic, so requests written at once never share one', () => {
    expect(shareTopics(pool, [4, 3, 3], true)).toEqual([['A', 'B', 'C', 'D'], ['E', 'F', 'G'], ['H', 'I', 'J']]);
    // A request takes only as many as it writes; the rest of the pool is left unused.
    expect(shareTopics(pool, [3], true)).toEqual([['A', 'B', 'C']]);
  });

  it('goes round the pool again only once every topic has a question', () => {
    expect(shareTopics(['A', 'B', 'C'], [4, 3], true)).toEqual([['A', 'B', 'C', 'A'], ['B', 'C', 'A']]);
  });

  it('splits the pool into a share each when topics may be skipped', () => {
    expect(shareTopics(pool, [4, 4], false)).toEqual([['A', 'B', 'C', 'D', 'E'], ['F', 'G', 'H', 'I', 'J']]);
    // Too few topics to share out: each request chooses from all of them.
    expect(shareTopics(['A'], [4, 4], false)).toEqual([['A'], ['A']]);
  });
});

describe('partInstruction', () => {
  it('names the part, the whole and the slice to write', () => {
    expect(partInstruction({ index: 1, of: 3, total: 12 }, 4)).toContain('part 2 of 3 of one 12-question set');
    expect(partInstruction({ index: 1, of: 3, total: 12 }, 4)).toContain('only on slice 2.');
  });
});
