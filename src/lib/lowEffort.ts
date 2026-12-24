import { answerToText } from '@/lib/richText';

/**
 * Answers that are not an attempt at the question: a blank, "idk", "no idea lol",
 * "???", keyboard mash. Nothing is marked while any question has one: every
 * answering page refuses to submit, mark-answers refuses to mark, and a timed
 * paper whose clock runs out with one is left unmarked.
 *
 * Deliberately conservative: refusing a real answer is worse than letting junk
 * through. The mash rules read words in lowercase or with only a first capital
 * (phones type "Asdfgh"); in capitals or beside a digit only a run along the
 * keyboard counts, so formulae (MgCl2, NaCl), acronyms (CCTV) and maths are never
 * caught. A non-answer phrase only counts when it is the whole answer, so "not
 * sure, but it's osmosis" is a real attempt. An extended question
 * (EXTENDED_MARKS) also needs at least MIN_EXTENDED_WORDS words.
 */

/** Marked by code against a key, so a letter or a plotted point is never junk, only blank. */
const CODE_MARKED = new Set(['mcq', 'plot', 'diagram']);

const NON_ANSWERS = new Set([
  'idk', 'idek', 'dk', 'dunno', 'i dunno', 'idc',
  'dont know', 'i dont know', 'do not know', 'i do not know', 'dont really know', 'i dont really know',
  'no idea', 'i have no idea', 'i got no idea', 'not sure', 'im not sure', 'i am not sure',
  'no clue', 'i have no clue', 'not a clue', 'havent a clue', 'i havent a clue',
  'forgot', 'i forgot', 'cant remember', 'i cant remember', 'dont remember', 'i dont remember',
  'dont care', 'i dont care', 'whatever', 'no answer', 'no comment',
  'hi', 'hey', 'ok', 'okay', 'bruh', 'blah', 'bla', 'test', 'stuff', 'something', 'random', 'help', 'skip',
  'n a', 'cba', 'dont wanna', 'i dont wanna', 'cant be bothered', 'i cant be bothered',
  'hard', 'too hard', 'this is hard', 'this is too hard', 'its hard', 'its too hard',
]);

/** "I don't know how to do this", "idk what it means", "we haven't learnt this": said with no content word. */
const NON_ANSWER_SENTENCE = new RegExp(
  '^(?:(?:i|im|am|we|ive|have) )*' +
    '(?:idk|idek|dunno|(?:dont|do not|didnt|did not) (?:know|understand|get|remember)|didnt (?:revise|learn)|' +
    'havent (?:learnt|learned|done|revised|covered)|no idea|no clue|not sure|cant (?:do|answer|remember)|' +
    'forgot|the answer is idk)' +
    '(?: (?:what|how|why|to|do|the|this|that|it|is|any|of|answer|question|topic|one|means?|anything|yet|about|at|all))*$'
);

/** From this many marks a question asks for extended writing, so a word or two is no attempt. */
const EXTENDED_MARKS = 6;
const MIN_EXTENDED_WORDS = 5;

/** Said around a non-answer ("idk sorry", "no idea lol"), never an answer on their own. */
const FILLER = new Set([
  'sorry', 'soz', 'lol', 'lmao', 'lmfao', 'tbh', 'honestly', 'really', 'literally', 'genuinely',
  'um', 'umm', 'uh', 'uhh', 'er', 'erm', 'bro', 'sir', 'miss',
]);
const LAUGH_OR_HUM = /^(?:(?:ha)+h?|(?:he)+h?|(?:lo)+l|h+m+|u+m+|e+r+m*)$/;

const KEYBOARD_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const KEYBOARD_RUNS = [...KEYBOARD_ROWS, ...KEYBOARD_ROWS.map((row) => [...row].reverse().join(''))];

const isFiller = (word: string) => FILLER.has(word) || LAUGH_OR_HUM.test(word);

// Accented vowels are vowels: "brûlé" and "tschüss" are French and German answers, not mash.
const VOWELS = 'aeiouyàáâäæèéêëìíîïòóôöœùúûüýÿ';
const CONSONANT_RUN = new RegExp(`[^${VOWELS}]{6}`);
const HAS_VOWEL = new RegExp(`[${VOWELS}]`);

/** Real terms a student may type in lowercase that have no vowel. */
const VOWELLESS_TERMS = new Set(['html', 'http', 'https', 'smtp', 'dhcp', 'sftp', 'cctv', 'ptsd', 'hplc']);

/** A run along the keyboard: "asdf", "QWERTY". */
const isKeyboardRun = (word: string) => word.length >= 4 && KEYBOARD_RUNS.some((run) => run.includes(word));

/** Home-row letters around a home-row run: "asdasd", "asdfasdf". Asda is a real business. */
const isHomeRowMash = (word: string) =>
  word !== 'asda' && /^(?=.*(?:asd|sdf|dfg|fgh|ghj|hjk|jkl|lkj|fds|dsa))[asdfghjkl]{4,}$/.test(word);

/** A word, in lowercase, that is keyboard mash: "aaaa", "sdkjfh", "qwerty", "hjkd", "uiuiui". */
const isMash = (word: string) =>
  word === 'asd' ||
  word === 'sdf' ||
  isKeyboardRun(word) ||
  isHomeRowMash(word) ||
  /^(.{2,3})\1{2,}.?$/.test(word) ||
  /(.)\1\1/.test(word) ||
  // German "sch" is one sound: "deutschsprachig" runs six consonants without it.
  CONSONANT_RUN.test(word.replace(/sch/g, 's')) ||
  (word.length >= 4 && !HAS_VOWEL.test(word) && !VOWELLESS_TERMS.has(word));

export function isLowEffortAnswer(answer: string): boolean {
  const text = answerToText(answer).trim();
  if (!text) return false;
  if (!/[\p{L}\p{N}]/u.test(text)) return true;

  const phrase = text
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((word) => word && !isFiller(word))
    .filter((word, index, words) => word !== words[index - 1])
    .join(' ');
  if (!phrase || NON_ANSWERS.has(phrase) || NON_ANSWER_SENTENCE.test(phrase)) return true;

  const hasDigit = /\p{N}/u.test(text);
  const words = text
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[’']/g, '')
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
  return (
    words.length > 0 &&
    words.every((word) => {
      const lower = word.toLowerCase();
      if (isKeyboardRun(lower) || (!hasDigit && (isFiller(lower) || NON_ANSWERS.has(lower)))) return true;
      if (hasDigit) return isHomeRowMash(lower);
      return word.slice(1) === lower.slice(1) && isMash(lower);
    })
  );
}

/** A word or two on an extended question. Maths, numbers and lists of letters ("A, C, F") are left alone. */
function isTooShort(answer: string, marks: number): boolean {
  if (marks < EXTENDED_MARKS) return false;
  const text = answerToText(answer);
  if (/[\p{N}\p{Sm}$\\]/u.test(text)) return false;
  const words = text.replace(/[’']/g, '').match(/\p{L}+/gu) ?? [];
  return words.length < MIN_EXTENDED_WORDS && words.some((word) => word.length > 1);
}

/** Questions whose answer may be one letter: "which vitamin", "the unit of current", "complete the gap". */
const LETTER_QUESTION =
  /[$=]|\b(?:letters?|symbols?|units?|vitamins?|nucleotides?|bases?|blood|alleles?|genotypes?|label(?:led|s)?|statements?|gaps?|blanks?|missing|complete|fill|variables?|constants?|elements?|formulae?|hepatitis|programming)\b/i;

/** "w", "ww", "w w w": letters and nothing else, on a question that neither asks for one nor uses it. */
function isStrayLetter(answer: string, question: string, marks: number): boolean {
  const text = answerToText(answer).trim();
  if (/[\p{N}\p{Sm}$\\]/u.test(text)) return false;
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (words.length === 0 || !words.every((word) => /^(\p{L})\1*$/u.test(word))) return false;
  if (LETTER_QUESTION.test(question) || (marks <= 2 && /\bwhich\b/i.test(question))) return false;
  // "Make w the subject": the letter stands alone in the question. "a" and "I" are ordinary words there.
  const named = new Set(question.toLowerCase().match(/(?<![\p{L}'’])\p{L}(?!\p{L})/gu) ?? []);
  return !words.every((word) => word !== 'a' && word !== 'i' && named.has(word));
}

/** A graph or diagram that was never drawn on, or was cleared: every list in it is empty. */
function isBlankWidget(answer: string): boolean {
  if (!answer.trim()) return true;
  try {
    const value: unknown = JSON.parse(answer);
    const lists = value && typeof value === 'object' ? Object.values(value).filter(Array.isArray) : [];
    return lists.length > 0 && lists.every((list) => list.length === 0);
  } catch {
    return false;
  }
}

/** Indices of the questions with no real answer: blank, of any type, low-effort, or far too short for its marks. */
export function findMissingAnswers(
  questions: { questionType?: string; question?: string; marks?: number }[],
  answers: string[]
): number[] {
  return questions.flatMap((question, index) => {
    const answer = answers[index] ?? '';
    const missing = CODE_MARKED.has(question.questionType ?? '')
      ? isBlankWidget(answer)
      : !answerToText(answer).trim() ||
        isLowEffortAnswer(answer) ||
        isTooShort(answer, question.marks ?? 0) ||
        isStrayLetter(answer, question.question ?? '', question.marks ?? 0);
    return missing ? [index] : [];
  });
}

const listQuestions = (indices: number[]): string => {
  const numbers = indices.map((index) => index + 1);
  return numbers.length === 1
    ? String(numbers[0])
    : `${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`;
};

/** What a student is told when an answer has nothing to do with its question (answerRelevance.ts). */
export const irrelevantAnswerMessage = (indices: number[]): string =>
  indices.length === 1
    ? `Your answer to question ${listQuestions(indices)} doesn't answer the question. Change it, then submit again. Nothing has been marked.`
    : `Your answers to questions ${listQuestions(indices)} don't answer the questions. Change them, then submit again. Nothing has been marked.`;

/** What a student is told when submitting is refused. */
export function missingAnswerMessage(indices: number[]): string {
  const list = listQuestions(indices);
  const hint = `Anything worth ${EXTENDED_MARKS} marks or more needs at least a full sentence.`;
  return indices.length === 1
    ? `Question ${list} needs a real answer before this can be marked. ${hint}`
    : `Questions ${list} need real answers before this can be marked. ${hint}`;
}
