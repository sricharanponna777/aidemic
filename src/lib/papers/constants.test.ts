import { describe, expect, it } from 'vitest';
import { answerLineCount } from './constants';

describe('answerLineCount', () => {
  it('gives the chosen number of lines up to 6 marks', () => {
    expect([1, 2, 3, 4, 5, 6].map(answerLineCount)).toEqual([2, 3, 6, 10, 12, 16]);
  });

  it('adds at least four lines a mark after that, and more as the marks rise', () => {
    expect([8, 12, 20, 30, 40, 50].map(answerLineCount)).toEqual([24, 41, 77, 126, 181, 240]);
    for (let marks = 7; marks <= 50; marks += 1) {
      expect(answerLineCount(marks) - answerLineCount(marks - 1)).toBeGreaterThanOrEqual(4);
    }
  });
});
