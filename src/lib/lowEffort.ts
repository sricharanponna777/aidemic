import { answerToText } from '@/lib/richText';

/**
 * Answers that are not an attempt at the question: a blank, "idk", "no idea lol",
 * "???", keyboard mash. Nothing is marked while any question has one: every
 * answering page refuses to submit, mark-answers refuses to mark, and a timed
 * paper whose clock runs out with one is left unmarked.
 *
 * Deliberately conservative: refusing a real answer is worse than letting junk
 * through. The mash rules only read words typed all in lowercase with no digit in
 * the answer, so formulae (MgCl2, NaCl), acronyms (CCTV) and maths are never
 * caught, and a non-answer phrase only counts when it is the whole answer, so
 * "not sure, but it's osmosis" is a real attempt.
 */

/** Marked by code against a key, so a letter or a plotted point is never junk, only blank. */
const CODE_MARKED = new Set(['mcq', 'plot', 'diagram']);

const NON_ANSWERS = new Set([
  'idk', 'idek', 'dk', 'dunno', 'i dunno', 'idc',
  'dont know', 'i dont know', 'do not know', 'i do not know', 'dont really know', 'i dont really know',
  'no idea', 'i have no idea', 'i got no idea', 'not sure', 'im not sure', 'i am not sure',
  'no clue', 'i have no clue', 'not a clue', 'havent a clue', 'i havent a clue',
  'forgot', 'i forgot', 'cant remember', 'i cant remember', 'dont remember', 'i dont remember',
  'dont care', 'i dont care', 'whatever', 'no answer',
]);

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

/** A lowercase word that is keyboard mash: "aaaa", "sdkjfh", "qwerty", "hjkd". */
const isMash = (word: string) =>
  /(.)\1\1/.test(word) ||
  // German "sch" is one sound: "deutschsprachig" runs six consonants without it.
  CONSONANT_RUN.test(word.replace(/sch/g, 's')) ||
  (word.length >= 4 && !HAS_VOWEL.test(word)) ||
  (word.length >= 4 && KEYBOARD_RUNS.some((run) => run.includes(word)));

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
  if (!phrase || NON_ANSWERS.has(phrase)) return true;

  if (/\p{N}/u.test(text)) return false;
  const words = text
    .replace(/\\[a-zA-Z]+/g, ' ')
    .replace(/[’']/g, '')
    .split(/[^\p{L}]+/u)
    .filter(Boolean);
  return (
    words.length > 0 &&
    words.every((word) => {
      const lower = word.toLowerCase();
      if (isFiller(lower) || NON_ANSWERS.has(lower)) return true;
      return word === lower && isMash(word);
    })
  );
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

/** Indices of the questions with no real answer: blank, of any type, or low-effort writing. */
export function findMissingAnswers(questions: { questionType?: string }[], answers: string[]): number[] {
  return questions.flatMap((question, index) => {
    const answer = answers[index] ?? '';
    const missing = CODE_MARKED.has(question.questionType ?? '')
      ? isBlankWidget(answer)
      : !answerToText(answer).trim() || isLowEffortAnswer(answer);
    return missing ? [index] : [];
  });
}

/** What a student is told when submitting is refused. */
export function missingAnswerMessage(indices: number[]): string {
  const numbers = indices.map((index) => index + 1);
  const list =
    numbers.length === 1
      ? String(numbers[0])
      : `${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`;
  return numbers.length === 1
    ? `Question ${list} needs a real answer before this can be marked.`
    : `Questions ${list} need real answers before this can be marked.`;
}
