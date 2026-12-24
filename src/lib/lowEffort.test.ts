import { describe, expect, it } from 'vitest';
import { findMissingAnswers, irrelevantAnswerMessage, isLowEffortAnswer, missingAnswerMessage } from './lowEffort';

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
    // Phones capitalise the first letter.
    'Asdfgh',
    'Sdkjfh',
    'ASDFGH',
    'asdf123',
    'asd',
    'asdasd',
    'uiuiui',
    'blah blah blah',
    'test',
    'ok',
    'skip',
    'n/a',
    'I dont know the answer',
    "I don't know how to do this",
    'idk what this means',
    'idk bro what is this',
    'i have no idea what this is',
    "I don't understand the question",
    "we haven't learnt this yet",
    'This is too hard',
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
    'Asda',
    'Html',
    'https',
    'Na',
    'ASD',
    'FGH',
    'Banana',
    'Afghan',
    '16 kbps',
    '20 mmHg',
    'hard water',
    'Hello',
    'nothing',
    "They didn't know the germ theory",
    "I don't know how to explain it but particles spread out",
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

  it('needs more than a word or two on an extended question', () => {
    const essay = { questionType: 'open', question: 'Which statements are true? Write the letters.', marks: 6 };
    const short = { questionType: 'open', marks: 4 };
    expect(findMissingAnswers([essay, essay, short], ['good', 'he was sad', 'Diffusion'])).toEqual([0, 1]);
    expect(
      findMissingAnswers([essay, essay, essay, essay], ['Macbeth is driven by ambition', 'x = 3', 'A, C, F', '$\\sqrt{x}$'])
    ).toEqual([]);
  });

  it.each([
    ['Explain how osmosis works.', 'w'],
    ['Explain how osmosis works.', '<p>W</p>'],
    ['Explain how osmosis works.', 'ww'],
    ['Explain how osmosis works.', 'w w w'],
    ['Describe a cell.', 'a'],
    ["State Newton's first law.", 's'],
  ])('refuses a stray letter: %j answered %j', (question, answer) => {
    expect(findMissingAnswers([{ questionType: 'open', question, marks: 2 }], [answer])).toEqual([0]);
  });

  it.each([
    ['Which vitamin prevents scurvy?', 'C'],
    ['State the chemical symbol for tungsten.', 'W'],
    ['Name the quantity shown by w in the diagram.', 'w'],
    ['Simplify $w^2 / w$', 'w'],
    ['Give the genotype of the offspring.', 'bb'],
    ['How many sides has a square?', '4'],
    ['Name a city.', 'Ur'],
  ])('keeps a letter the question can be answered with: %j answered %j', (question, answer) => {
    expect(findMissingAnswers([{ questionType: 'open', question, marks: 1 }], [answer])).toEqual([]);
  });

  it('counts a question with no answer sent as blank', () => {
    expect(findMissingAnswers([open, open], ['Osmosis'])).toEqual([1]);
  });
});

describe('irrelevantAnswerMessage', () => {
  it('names the questions, numbered from 1', () => {
    expect(irrelevantAnswerMessage([2])).toMatch(/^Your answer to question 3 doesn't/);
    expect(irrelevantAnswerMessage([0, 4])).toMatch(/^Your answers to questions 1 and 5 don't/);
  });
});

describe('missingAnswerMessage', () => {
  it('names one question or several, numbered from 1', () => {
    expect(missingAnswerMessage([2])).toMatch(/^Question 3 needs a real answer before this can be marked\./);
    expect(missingAnswerMessage([0, 4])).toMatch(/^Questions 1 and 5 need real answers/);
    expect(missingAnswerMessage([0, 1, 6])).toMatch(/^Questions 1, 2 and 7 need real answers/);
  });
});
