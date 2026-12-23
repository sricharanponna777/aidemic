import { describe, expect, it } from 'vitest';
import { needsAttention, nextTopicIndex, pathState, summariseTopic } from './learningPath';

describe('pathState', () => {
  it('reads measured evidence first', () => {
    expect(pathState('mastered', null)).toBe('strong');
    expect(pathState('secure', 'red')).toBe('strong');
    expect(pathState('developing', 'green')).toBe('shaky');
    // A student who rated it green and then failed questions on it sees it go red.
    expect(pathState('weak', 'green')).toBe('weak');
  });

  it('falls back to the self-rating only where nothing is measured', () => {
    expect(pathState('unknown', 'green')).toBe('strong');
    expect(pathState('unknown', 'amber')).toBe('shaky');
    expect(pathState('unknown', 'red')).toBe('weak');
  });

  it('never calls an unmeasured, unrated subtopic weak', () => {
    expect(pathState('unknown', null)).toBe('untouched');
  });
});

describe('summariseTopic', () => {
  it('is complete only when every subtopic is strong', () => {
    expect(summariseTopic(['strong', 'strong']).status).toBe('complete');
    expect(summariseTopic(['strong', 'shaky']).status).toBe('started');
    expect(summariseTopic(['strong', 'untouched']).status).toBe('started');
  });

  it('is untouched when nothing has evidence, and for an empty topic', () => {
    expect(summariseTopic(['untouched', 'untouched']).status).toBe('untouched');
    expect(summariseTopic([]).status).toBe('untouched');
  });

  it('counts each state', () => {
    expect(summariseTopic(['strong', 'weak', 'weak', 'untouched'])).toEqual({
      total: 4,
      counts: { strong: 1, shaky: 0, weak: 2, untouched: 1 },
      status: 'started',
    });
  });
});

describe('nextTopicIndex', () => {
  it('points at the first topic that is not complete', () => {
    expect(nextTopicIndex(['complete', 'complete', 'started', 'untouched'])).toBe(2);
    expect(nextTopicIndex(['complete', 'untouched', 'started'])).toBe(1);
  });

  it('is -1 when everything is complete or there are no topics', () => {
    expect(nextTopicIndex(['complete', 'complete'])).toBe(-1);
    expect(nextTopicIndex([])).toBe(-1);
  });
});

describe('needsAttention', () => {
  const items = [
    { name: 'a', state: 'strong' as const },
    { name: 'b', state: 'untouched' as const },
    { name: 'c', state: 'shaky' as const },
    { name: 'd', state: 'weak' as const },
    { name: 'e', state: 'weak' as const },
  ];

  it('puts weak before shaky before unseen, keeping specification order for ties', () => {
    expect(needsAttention(items, 10).map((item) => item.name)).toEqual(['d', 'e', 'c', 'b']);
  });

  it('leaves strong subtopics out and honours the limit', () => {
    expect(needsAttention(items, 2).map((item) => item.name)).toEqual(['d', 'e']);
  });
});
