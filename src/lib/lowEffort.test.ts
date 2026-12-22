import { describe, expect, it } from 'vitest';
import { findLowEffortAnswers, isLowEffortAnswer, lowEffortMessage } from './lowEffort';

describe('isLowEffortAnswer', () => {
  it.each([
    'idk',
    'IDK',
    'i dunno',
    "I don't know",
    'I DONT KNOW!!',
    'dont know sorry',
    'no idea lol',
    'Not sure.',
    'idk idk idk',
    'hmmm',
    'lol',
    'hahaha',
    '???',
    '...',
    '-',
    'asdf',
    'asdfghjkl',
    'qwerty',
    'aaaaaaa',
    'jfjfjfjfj',
    'sdkjfhskdjf',
    'hjkd',
    'ajsdhfkajsdh kjhkjh',
    'idk asdf',
    '<p>idk</p>',
    '<p>i dont know</p><p></p>',
  ])('refuses %j', (answer) => {
    expect(isLowEffortAnswer(answer)).toBe(true);
  });

  it.each([
    '',
    '   ',
    '<p></p>',
    'Paris',
    'x = 3',
    '42',
    'No',
    'None',
    'Mitochondria',
    'photosynthesis',
    'CCTV',
    'NaCl',
    'MgCl',
    'MgCl2',
    'Cwm',
    'rhythm',
    'strengths',
    'lengths',
    'π',
    '$\\sqrt{2}$',
    '$\\frac{1}{2}$',
    '$\\sqrt{x}$',
    'a < b and c > d',
    'idk but I think it is osmosis',
    "I'm not sure, but the answer is diffusion",
    'The cell wall stops the cell bursting.',
    'flask',
    'glass',
    'Testing',
  ])('accepts %j', (answer) => {
    expect(isLowEffortAnswer(answer)).toBe(false);
  });
});

describe('findLowEffortAnswers', () => {
  it('skips questions marked by code, and blank answers', () => {
    const questions = [
      { questionType: 'open' },
      { questionType: 'mcq' },
      { questionType: 'open' },
      { questionType: 'plot' },
      { questionType: 'open' },
    ];
    expect(findLowEffortAnswers(questions, ['idk', 'A', '', '{"points":[]}', 'asdfgh'])).toEqual([0, 4]);
  });
});

describe('lowEffortMessage', () => {
  it('names one question or several, numbered from 1', () => {
    expect(lowEffortMessage([2])).toMatch(/^Question 3 doesn't/);
    expect(lowEffortMessage([0, 4])).toMatch(/^Questions 1 and 5 don't/);
    expect(lowEffortMessage([0, 1, 6])).toMatch(/^Questions 1, 2 and 7 don't/);
  });
});
