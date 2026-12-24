import { describe, expect, it } from 'vitest';
import { findMissingAnswers, isLowEffortAnswer, missingAnswerMessage } from './lowEffort';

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
    // Language courses: accented vowels and German consonant clusters are real words.
    'brûlé',
    'tschüss',
    'deutschsprachig',
    'été',
    "j'ai mangé une pizza",
    'ich heiße Max',
    '¿dónde está?',
    'me llamo Ana',
  ])('accepts %j', (answer) => {
    expect(isLowEffortAnswer(answer)).toBe(false);
  });
});

describe('findMissingAnswers', () => {
  const open = { questionType: 'open' };
  const mcq = { questionType: 'mcq' };
  const plot = { questionType: 'plot' };
  const diagram = { questionType: 'diagram' };

  it('flags blanks of every type and low-effort writing', () => {
    expect(findMissingAnswers([open, mcq, open, plot, open, diagram], ['idk', '', '<p></p>', '', 'asdfgh', ''])).toEqual([
      0, 1, 2, 3, 4, 5,
    ]);
  });

  it('flags a graph or diagram that was cleared', () => {
    expect(findMissingAnswers([diagram], ['{"labels":[],"connections":[],"slots":[]}'])).toEqual([0]);
  });

  it('passes real answers, picked options and anything drawn', () => {
    const answers = [
      'Water moves across a membrane',
      'A',
      '{"chartType":"scatter","scatterPoints":[{"x":1,"y":2}]}',
      '{"labels":[{"nodeId":"n1","label":"Nucleus"}],"connections":[],"slots":[]}',
    ];
    expect(findMissingAnswers([open, mcq, plot, diagram], answers)).toEqual([]);
  });

  it('counts a question with no answer sent as blank', () => {
    expect(findMissingAnswers([open, open], ['Osmosis'])).toEqual([1]);
  });
});

describe('missingAnswerMessage', () => {
  it('names one question or several, numbered from 1', () => {
    expect(missingAnswerMessage([2])).toBe('Question 3 needs a real answer before this can be marked.');
    expect(missingAnswerMessage([0, 4])).toMatch(/^Questions 1 and 5 need real answers/);
    expect(missingAnswerMessage([0, 1, 6])).toMatch(/^Questions 1, 2 and 7 need real answers/);
  });
});
