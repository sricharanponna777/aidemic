import { LANGUAGE_COURSES, LANGUAGES, languageThemes, type LanguageSubject } from '@/lib/curriculum/languages';
import type { RealBlock, RealPaper } from './realPapers';

/**
 * The real papers of the UK language courses (AQA and Pearson Edexcel GCSE and A-Level
 * French, German and Spanish), for full mocks. Read from the boards' specifications and
 * sample assessment materials on 23 December 2026:
 *
 * - AQA GCSE 8652/8662/8692: Paper 1 Listening (Foundation 35 min, 40 marks; Higher 45 min,
 *   50 marks, each with a dictation), Paper 3 Reading (45 min / 1 h, 50 marks, with a
 *   translation into English) and Paper 4 Writing (1h10 / 1h15, 50 marks). Paper 2 is
 *   Speaking. Listening items are heard twice.
 * - Edexcel GCSE 1FR1/1GN1/1SP1 Issue 2: Paper 2 Listening (45 min / 1 h, 50 marks, with a
 *   dictation), Paper 3 Reading (45 min / 1 h, 50 marks) and Paper 4 Writing (1h15 / 1h20,
 *   50 marks), from the Paper 4 Teacher Guide's table of questions. Paper 1 is Speaking.
 *   Every extract is played three times.
 * - AQA A-Level 7652/7662/7692: Paper 1 Listening, Reading and Writing (2h30, 100 marks) and
 *   Paper 2 Writing (2 h, 80 marks: two essays on set works). Paper 3 is Speaking.
 * - Edexcel A-Level 9FR0/9GN0/9SP0: Paper 1 Listening, reading and translation (2 h, 80
 *   marks) and Paper 2 Written response to works and translation (2h40, 120 marks). Paper 3
 *   is Speaking. Students control the A-Level recordings themselves.
 *
 * The three languages of a board and level sit the same papers, so they are built from one
 * function each. GCSE tiers differ in time, marks and questions, so a tiered course has a
 * Foundation set as well (FOUNDATION_PAPERS). The question marks within the GCSE
 * comprehension sections and the A-Level listening and reading sections are not printed in
 * the specifications: they follow the sample papers' totals and question counts.
 */

const block = (label: string, marks: number, topics: string[], questions: number[], extra: Partial<RealBlock> = {}): RealBlock => ({
  label,
  marks,
  topics,
  questions,
  ...extra,
});
const paper = (name: string, title: string, marks: number, minutes: number, blocks: RealBlock[], note?: string): RealPaper => ({
  name,
  title,
  marks,
  minutes,
  blocks,
  ...(note ? { note } : {}),
});
const times = (count: number, marks: number) => Array<number>(count).fill(marks);

const GCSE_RUBRIC = 'Every question is set in English. ';

const comprehension = (language: string, words: string, plays: string) =>
  `Each question has its own short recording in ${language}, ${words}: a monologue, conversation, announcement, interview or ` +
  `report, by one or two speakers. ${plays} Questions are in English and answered in English. Vary the forms across the ` +
  'section: multiple choice (letters A-D printed in the question), which statements are true, and short answers asking ' +
  'for details, opinions and reasons, with some that turn on tense, negatives or who said what.';

const reading = (language: string, words: string) =>
  `Each question prints its own short text in ${language} (${words}): a message, advert, web post, article or an adapted ` +
  'literary extract. Questions are in English and answered in English. Vary the forms across the section: multiple ' +
  'choice (letters printed in the question), true / false / not mentioned, gap-filling in English, and short answers ' +
  'giving details, opinions and reasons.';

const translateInto = (language: string, what: string) =>
  `A translation into ${language}: print ${what} in English, numbered, on one theme, using the tenses, opinions and ` +
  `connectives the level calls for. The mark scheme gives a correct ${language} version and what earns each mark.`;

const translateFrom = (language: string, what: string) =>
  `A translation into English: print ${what} in ${language}, on one theme. The mark scheme gives an accepted English ` +
  'version and what earns each mark.';

const task = (language: string, words: string, extra: string) =>
  `A writing task in ${language} of ${words}, offered as a choice of two (Either / Or): write both alternatives in full, ` +
  `each with its bullet points, and tell the student to answer one. ${extra} The mark scheme gives points for content, ` +
  'range of language and accuracy, for each alternative.';

const NO_PHOTO =
  'There is no photo in this mock: open the question with "[Photo: …]", describing a clear everyday scene in one ' +
  'sentence in English, then set the task on it.';

// ------------------------------------------------------------------------- GCSE

function aqaGcse(language: string, themes: string[], higher: boolean): RealPaper[] {
  const [listen, dictation, readMin, readWords, sentences] = higher
    ? [40, 10, 60, '60-150 words', 'five sentences of at least 50 words in all']
    : [32, 8, 45, '40-100 words', 'five sentences of at least 35 words in all'];
  const listening = paper(
    'Paper 1',
    'Listening',
    listen + dictation,
    higher ? 45 : 35,
    [
      block('Section A: Listening comprehension', listen, themes, times(listen / 4, 4), {
        listen: { plays: 2 },
        note: comprehension(language, higher ? 'of 60-120 words' : 'of 30-80 words', 'Each recording is heard twice.'),
      }),
      block('Section B: Dictation', dictation, themes, [dictation], {
        listen: { dictation: { sentences: higher ? 5 : 4, minWords: higher ? 30 : 20, chunked: true } },
      }),
    ],
    GCSE_RUBRIC + 'The time includes 5 minutes to read the paper before the recording starts.'
  );
  const readingPaper = paper(
    'Paper 3',
    'Reading',
    50,
    readMin,
    [
      block('Section A: Reading comprehension', 40, themes, times(10, 4), { note: reading(language, readWords) }),
      block('Section B: Translation into English', 10, themes, [10], { note: translateFrom(language, sentences) }),
    ],
    GCSE_RUBRIC
  );
  const writing = higher
    ? paper(
        'Paper 4',
        'Writing',
        50,
        75,
        [
          block('Question 1: Translation', 10, themes, [10], { note: translateInto(language, sentences) }),
          block('Question 2', 15, themes, [15], {
            note: task(language, 'about 90 words', 'Each alternative has three bullet points, calling for past, present and future.'),
          }),
          block('Question 3', 25, themes, [25], {
            note: task(language, 'about 150 words', 'Each alternative has two bullet points, calling for opinions with reasons.'),
          }),
        ],
        GCSE_RUBRIC + `The student writes in ${language}.`
      )
    : paper(
        'Paper 4',
        'Writing',
        50,
        70,
        [
          block('Question 1: Photo', 10, themes, [10], {
            note: `${NO_PHOTO} Ask for five sentences in ${language} about the photo, two marks each.`,
          }),
          block('Question 2', 10, themes, [10], {
            note: `A short message or post in ${language} of about 50 words, covering five bullet points.`,
          }),
          block('Question 3: Grammar', 5, themes, [5], {
            note: `Five ${language} sentences, each with a gap and three words to choose from (A, B, C), testing grammar; one mark each.`,
          }),
          block('Question 4: Translation', 10, themes, [10], { note: translateInto(language, sentences) }),
          block('Question 5', 15, themes, [15], {
            note: task(language, 'about 90 words', 'Each alternative has three bullet points, calling for past, present and future.'),
          }),
        ],
        GCSE_RUBRIC + `The student writes in ${language}.`
      );
  return [listening, readingPaper, writing];
}

function edexcelGcse(language: string, themes: string[], higher: boolean): RealPaper[] {
  const listening = paper(
    'Paper 2',
    'Listening',
    50,
    higher ? 60 : 45,
    [
      block(
        'Section A: Listening comprehension',
        40,
        themes,
        higher ? [4, 4, 4, 4, 4, 5, 5, 5, 5] : [4, 4, 4, 4, 3, 3, 3, 3, 4, 4, 4],
        {
          listen: { plays: 3 },
          note: comprehension(language, higher ? 'of 60-120 words' : 'of 30-80 words', 'Each recording is played three times.'),
        }
      ),
      block('Section B: Dictation', 10, themes, [10], {
        listen: { dictation: { sentences: 6, gaps: higher ? 2 : 3 } },
      }),
    ],
    GCSE_RUBRIC + 'The time includes 5 minutes to read the paper before the recording starts.'
  );
  const readingPaper = paper(
    'Paper 3',
    'Reading',
    50,
    higher ? 60 : 45,
    [
      block(
        'Section A: Reading comprehension',
        40,
        themes,
        higher ? times(8, 5) : [4, 4, 4, 4, 4, 5, 5, 5, 5],
        { note: reading(language, higher ? '60-150 words' : '40-100 words') }
      ),
      block('Section B: Translation into English', 10, themes, [10], {
        note: translateFrom(language, higher ? 'a short paragraph of about 50 words' : 'five short sentences of about 35 words in all'),
      }),
    ],
    GCSE_RUBRIC
  );
  const writing = higher
    ? paper(
        'Paper 4',
        'Writing',
        50,
        80,
        [
          block('Question 1', 18, themes, [18], {
            note: task(language, '80-90 words', 'An informal context (to a friend, a blog). The bullet points call for an opinion with reasons, something in the past and plans for the future.'),
          }),
          block('Question 2', 22, themes, [22], {
            note: task(language, '130-150 words', 'A formal context (an article, a review, a letter). The bullet points call for pros and cons, explanation and narrative in the past, present and future.'),
          }),
          block('Question 3: Translation', 10, themes, [10], {
            note: translateInto(language, 'a paragraph of five sentences, 50-55 words, mixing first and third person'),
          }),
        ],
        GCSE_RUBRIC + `The student writes in ${language}.`
      )
    : paper(
        'Paper 4',
        'Writing',
        50,
        75,
        [
          block('Question 1: Picture', 8, themes, [8], {
            note: `${NO_PHOTO} Ask for four short sentences in ${language} describing it, in the present tense.`,
          }),
          block('Question 2', 14, themes, [14], {
            note: task(language, '40-50 words', 'A formal context (a school website, a survey). The bullet points call for opinions and facts in the present and future.'),
          }),
          block('Question 3', 18, themes, [18], {
            note: task(language, '80-90 words', 'An informal context (to a friend, a blog). The bullet points call for an opinion with reasons, something in the past and plans for the future.'),
          }),
          block('Question 4: Translation', 10, themes, [10], {
            note: translateInto(language, 'five short sentences of 35-40 words in all, four in the present and one in the past, at least one in the third person'),
          }),
        ],
        GCSE_RUBRIC + `The student writes in ${language}.`
      );
  return [listening, readingPaper, writing];
}

// ---------------------------------------------------------------------- A-Level

const A_LEVEL_RUBRIC = (language: string) =>
  `This is an A-level paper: questions are set in ${language} and answered in ${language}, except a translation into English. `;

const essay = (language: string, words: string) =>
  `One essay question on the student's set work, offering a choice of two titles (Either / Or): write both in full in ` +
  `${language}, each a statement to discuss or a question about the work, and tell the student to answer one in about ` +
  `${words}. The mark scheme gives points for each title, for critical response and for range and accuracy of language.`;

function aqaALevel(language: string, themes: string[], texts: string[], films: string[]): RealPaper[] {
  return [
    paper(
      'Paper 1',
      'Listening, Reading and Writing',
      100,
      150,
      [
        block('Section A: Listening and responding', 30, themes, [5, 5, 5, 5, 10], {
          listen: {},
          note:
            `Each question has its own recording in ${language} of 120-250 words: an interview, report, discussion or ` +
            `podcast. Questions are in ${language}, answered in ${language}. The last asks for a summary in ${language} ` +
            'of what the recording says about two or three named points.',
        }),
        block('Section B: Reading and responding', 50, themes, [...times(8, 5), 10], {
          note:
            `Each question prints its own text in ${language} of 150-300 words: an article, web post, report or literary ` +
            `extract. Questions are in ${language}, answered in ${language}. The last asks for a summary in ${language} ` +
            'of what the text says about two or three named points.',
        }),
        block('Section C: Translation into English', 10, themes, [10], {
          note: translateFrom(language, 'one passage of at least 100 words'),
        }),
        block(`Section C: Translation into ${language}`, 10, themes, [10], {
          note: translateInto(language, 'one passage of at least 100 words'),
        }),
      ],
      A_LEVEL_RUBRIC(language)
    ),
    paper(
      'Paper 2',
      'Writing',
      80,
      120,
      [
        block('Question 1: A literary text', 40, [], [40], {
          choose: { key: 'work-1', label: 'Your first set work (a literary text)', count: 1, options: texts },
          note: essay(language, '300 words'),
        }),
        block('Question 2: A film or a second text', 40, [], [40], {
          choose: { key: 'work-2', label: 'Your second set work (a film or another text)', count: 1, options: [...texts, ...films] },
          note: essay(language, '300 words'),
        }),
      ],
      A_LEVEL_RUBRIC(language)
    ),
  ];
}

function edexcelALevel(language: string, themes: string[], texts: string[], films: string[]): RealPaper[] {
  return [
    paper(
      'Paper 1',
      'Listening, reading and translation',
      80,
      120,
      [
        block('Section A: Listening', 30, themes, [7, 7, 8, 8], {
          listen: {},
          note:
            `Each question has its own recording in ${language} of 120-250 words: an interview, report, discussion or ` +
            `podcast. Questions are in ${language}, answered in ${language}, with some answered in single words or phrases.`,
        }),
        block('Section B: Reading', 30, themes, times(5, 6), {
          note:
            `Each question prints its own text in ${language} of 150-300 words: an article, web post, report or literary ` +
            `extract. Questions are in ${language}, answered in ${language}.`,
        }),
        block('Section C: Translation into English', 20, themes, [20], {
          note: translateFrom(language, 'one passage of about 120 words'),
        }),
      ],
      A_LEVEL_RUBRIC(language)
    ),
    paper(
      'Paper 2',
      'Written response to works and translation',
      120,
      160,
      [
        block(`Section A: Translation into ${language}`, 20, themes, [20], {
          note: translateInto(language, 'one passage of about 100 words'),
        }),
        block('Section B: A literary text', 50, [], [50], {
          choose: { key: 'work-1', label: 'Your first set work (a literary text)', count: 1, options: texts },
          note: essay(language, '300-350 words'),
        }),
        block('Section B or C: A film or a second text', 50, [], [50], {
          choose: { key: 'work-2', label: 'Your second set work (a film or another text)', count: 1, options: [...texts, ...films] },
          note: essay(language, '300-350 words'),
        }),
      ],
      A_LEVEL_RUBRIC(language)
    ),
  ];
}

// ------------------------------------------------------------------------ table

function build(foundation: boolean) {
  return Object.fromEntries(
    Object.entries(LANGUAGE_COURSES).flatMap(([spec, course]) => {
      if (foundation && course.level !== 'gcse') return [];
      const language = LANGUAGES[course.subject as LanguageSubject];
      const themes = languageThemes(spec);
      const papers =
        course.level === 'gcse'
          ? (course.board === 'aqa' ? aqaGcse : edexcelGcse)(language, themes, !foundation)
          : (course.board === 'aqa' ? aqaALevel : edexcelALevel)(language, themes, course.texts, course.films);
      return [[spec, papers]];
    })
  ) as Record<string, RealPaper[]>;
}

/** Every language course's papers, at the Higher tier for GCSE. */
export const LANGUAGE_PAPERS = build(false);
/** GCSE language papers at the Foundation tier. */
export const LANGUAGE_FOUNDATION_PAPERS = build(true);

/** The paper of each language course that a mock cannot sit: Speaking, run by the student's teacher. */
export const LANGUAGE_NOT_SAT: Record<string, { name: string; title: string }> = Object.fromEntries(
  Object.entries(LANGUAGE_COURSES).map(([spec, course]) => [
    spec,
    { name: course.level === 'a-level' ? 'Paper 3' : course.board === 'aqa' ? 'Paper 2' : 'Paper 1', title: 'Speaking' },
  ])
);
