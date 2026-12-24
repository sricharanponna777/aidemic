import { getSavedSpecName, specifications, type UserSubject } from '@/lib/ai/subjectConfig';
import { ALL_BOARD_TOPICS } from '@/lib/curriculum/boardTopics';
import { ADDED_TOPICS } from '@/lib/curriculum/addedTopics';
import { LANGUAGE_FOUNDATION_PAPERS, LANGUAGE_NOT_SAT, LANGUAGE_PAPERS } from './languagePapers';

/**
 * The real exam papers of each UK course, for full mocks: every paper, with its marks,
 * its time allowed, and the seeded topics it examines.
 *
 * Marks and minutes come from each board's published specification (checked on
 * 21 December 2026; see CLAUDE.md for the figures not confirmed from a source). Topic and
 * option names are the **seeded** names -- the `topics` rows for the course, or for
 * English Literature its set-text options in specifications.json -- because a full mock
 * resolves them onto real topic ids. A name the syllabus does not have makes the course's
 * full mock unavailable rather than quietly smaller; realPapers.test.ts pins every name to
 * the static lists the seed was built from.
 *
 * A paper is a list of blocks, the real paper's sections. A block draws its questions from
 * its compulsory topics and/or one option set the student chooses once, when the mock is
 * created. `questions` fixes the block's question marks where the real paper fixes them
 * (essay papers); otherwise they are spread over the block's marks.
 */

export type RealChoice = {
  /** Unique within the course, across all of its papers: choices are stored by key. */
  key: string;
  label: string;
  count: number;
  options: string[];
};
/**
 * What a real English paper prints for a block, for the mock to print in its place.
 * - `extract`: a passage from the block's set text, cut from the bundled public-domain
 *   text (src/lib/setTexts). A set text still in copyright is named, not printed.
 * - `anthology-poem`: a named poem from the block's anthology cluster (`count` of them, one per
 *   alternative), printed when it is public domain (src/lib/setTexts/anthologies.ts).
 * - `unseen`: texts written for the paper; `brief` says what the real paper prints.
 */
export type RealGiven =
  | { kind: 'extract'; lines?: [number, number]; words?: [number, number] }
  | { kind: 'anthology-poem'; count?: number }
  | { kind: 'unseen'; brief: string };

/**
 * One question of an English block, as the real paper sets it: `ask` is the question's
 * form for the generator, and `choice` the number of alternatives the student picks one
 * from ("one essay question from a choice of two").
 */
export type RealTask = { ask: string; choice?: number };

/**
 * A language paper's listening section: each question is answered from its own recording,
 * written with the question and read aloud by text to speech (listening.ts). `plays` caps how
 * often the student may play it in a sitting (twice at AQA GCSE, three times at Edexcel);
 * without it they control it themselves, as at A-Level. A dictation is one question: its
 * sentences in the recording, each read in full, then in short sections (`chunked`, AQA) or
 * three times (Edexcel), for the student to write down; `gaps` of them are printed with one
 * word missing (Edexcel), the rest written out whole.
 */
export type RealListen = {
  plays?: number;
  dictation?: { sentences: number; minWords?: number; gaps?: number; chunked?: boolean };
};

export type RealBlock = {
  label?: string;
  marks: number;
  topics?: string[];
  /** One option set, or several sat in the same section (OCR A-Level Geography's global systems and governance). */
  choose?: RealChoice | RealChoice[];
  questions?: number[];
  /** English papers: what the paper prints for this block, in order. */
  given?: RealGiven[];
  /** English papers: one per entry of `questions`. A paper with tasks is generated a block at a time, texts first. */
  tasks?: RealTask[];
  /** English papers: this block is set on the texts of the block before it (AQA English Language's writing task, on its sources' theme), so it is written after that one. */
  follows?: boolean;
  /** How the block's questions are set, for the generator: a language paper's translation, a writing task's length. */
  note?: string;
  /** A language paper's listening section, written with its recordings. */
  listen?: RealListen;
};

/** A block's option sets, however many it has. */
export const choicesOf = (block: RealBlock): RealChoice[] => (block.choose ? [block.choose].flat() : []);
export type RealPaper = {
  name: string;
  /** OCR GCSE Maths numbers its Higher papers 4-6. */
  higherName?: string;
  title?: string;
  marks: number;
  minutes: number;
  blocks: RealBlock[];
  /** Appended to the generation prompt, e.g. that the paper is non-calculator. */
  note?: string;
};

const paper = (
  name: string,
  marks: number,
  minutes: number,
  content: string[] | RealBlock[],
  extra: Pick<RealPaper, 'title' | 'note' | 'higherName'> = {}
): RealPaper => ({
  name,
  marks,
  minutes,
  ...extra,
  blocks: typeof content[0] === 'string' ? [{ marks, topics: content as string[] }] : (content as RealBlock[]),
});

/** Topics of a re-seeded Edexcel or OCR course by their number in its specification (1-based). */
const T = (spec: string, ...numbers: number[]) => numbers.map((n) => ALL_BOARD_TOPICS[spec][n - 1]);
const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const ALL = (spec: string) => ALL_BOARD_TOPICS[spec];
/**
 * A course's options -- History units, set texts -- as specifications.json and the added
 * topics list them, optionally those whose code or title starts with `prefix`. History and
 * English Literature tables read them from there rather than repeating lists of up to 58.
 */
const OPTIONS = (spec: string, ...prefixes: string[]) => {
  const entry = Object.values(specifications)
    .flatMap((byType) => Object.values(byType).flatMap((bySubject) => Object.values(bySubject).flat()))
    .find((e) => e.name === spec);
  const all = [...(entry?.options ?? []), ...(ADDED_TOPICS[spec] ?? [])];
  return prefixes.length ? all.filter((name) => prefixes.some((p) => name.startsWith(p))) : all;
};
const choose = (key: string, label: string, count: number, options: string[]): RealChoice => ({
  key,
  label,
  count,
  options,
});
const PRE_RELEASE =
  'The real paper sets some questions on pre-released material. Instead, include any passage, data or ' +
  'context a question needs within the question itself.';

const NON_CALCULATOR =
  'This is a non-calculator paper: every question must be answerable by hand. Choose numbers that work ' +
  'without a calculator, and ask for exact answers (fractions, surds, multiples of π) where a real ' +
  'non-calculator paper would.';

const GCSE_MATHS = [
  'Number',
  'Algebra',
  'Ratio, proportion and rates of change',
  'Geometry and measures',
  'Probability',
  'Statistics',
];
const PURE = [
  'Proof',
  'Algebra and functions',
  'Coordinate geometry',
  'Sequences and series',
  'Trigonometry',
  'Exponentials and logarithms',
  'Differentiation',
  'Integration',
  'Numerical methods',
  'Vectors',
];

const BIOLOGY_1 = ['Cell biology', 'Organisation', 'Infection and response', 'Bioenergetics'];
const BIOLOGY_2 = ['Homeostasis and response', 'Inheritance, variation and evolution', 'Ecology'];
const CHEMISTRY_1 = [
  'Atomic structure and the periodic table',
  'Bonding, structure and properties of matter',
  'Quantitative chemistry',
  'Chemical changes',
  'Energy changes',
];
const CHEMISTRY_2 = [
  'Rate and extent of chemical change',
  'Organic chemistry',
  'Chemical analysis',
  'Chemistry of the atmosphere',
  'Using resources',
];
const PHYSICS_1 = ['Energy', 'Electricity', 'Particle model of matter', 'Atomic structure and radiation'];
const PRACTICALS = 'Required practical skills';

/** Every English task's reminder: the mock's texts carry no line numbers. */
const NO_LINES = 'Refer to parts of a text by paragraph or stanza, never by line number.';
const task = (ask: string, choice?: number): RealTask => (choice ? { ask, choice } : { ask });

/** "Write about: ...", the bullets AQA GCSE English Literature prints under its extract questions. */
const AQA_LIT_EXTRACT = (writer: string, whole: string) =>
  task(
    `Name the act and scene or chapter the extract comes from, and set it in one sentence ("At this point in the ${whole} ..."). ` +
      `Then: "Starting with this extract, how does ${writer} present [a character, relationship or theme]? Write about: ` +
      `how ${writer} presents [it] in this extract; how ${writer} presents [it] in the ${whole} as a whole."`
  );

const AQA_ENGLISH_LANGUAGE = [
  paper(
    'Paper 1',
    80,
    105,
    [
      {
        label: 'Section A · Reading',
        marks: 40,
        topics: ['Paper 1 · Fiction and creative writing'],
        questions: [4, 8, 8, 20],
        given: [
          {
            kind: 'unseen',
            brief:
              'Source A: one literature fiction extract of 650-750 words, the opening or a key moment of a 20th- or 21st-century novel or short story, written for this paper in polished literary prose. Give it an invented title, author and date line ("This extract is from the opening of a novel by ..., written in 1952."), as the real insert does.',
          },
        ],
        tasks: [
          task(`Q1: "Read again the first part of the source, [the first paragraph or two]. List four things from this part of the source about [a person, place or thing]." 4 marks, one per valid point. ${NO_LINES}`),
          task('Q2: "Look in detail at [a named paragraph] of the source. How does the writer use language to describe [it]? You could include the writer’s choice of: words and phrases; language features and techniques; sentence forms."'),
          task('Q3: "You now need to think about the whole of the source. This text is from [the opening of a novel]. How has the writer structured the text to interest you as a reader? You could write about: what the writer focuses your attention on at the beginning of the source; how and why the writer changes this focus as the source develops; any other structural features that interest you."'),
          task('Q4: "Focus this part of your answer on the second half of the source. A student said, ‘[a two-part statement about the extract]’. To what extent do you agree? In your response, you could: consider your own impressions of [the character or place]; evaluate how the writer [creates this]; support your response with references to the text."'),
        ],
      },
      {
        label: 'Section B · Writing',
        marks: 40,
        follows: true,
        topics: ['Paper 1 · Fiction and creative writing'],
        questions: [40],
        tasks: [
          task(
            'Q5: set a writing scenario linked to Source A\'s theme ("You are going to enter a creative writing competition. Your entry will be judged by a panel of people of your own age."), then offer the choice the real paper offers: "Either: Write a description of [a scene] as suggested by [a scene the question describes in words, standing in for the paper’s photograph]. Or: Write [a story / the opening part of a story] about [a prompt]. (24 marks for content and organisation, 16 marks for technical accuracy)"',
            2
          ),
        ],
      },
    ],
    { title: 'Explorations in creative reading and writing' }
  ),
  paper(
    'Paper 2',
    80,
    105,
    [
      {
        label: 'Section A · Reading',
        marks: 40,
        topics: ['Paper 2 · Viewpoints and perspectives'],
        questions: [4, 8, 12, 16],
        given: [
          {
            kind: 'unseen',
            brief:
              'Source A and Source B: two linked non-fiction or literary non-fiction texts on the same topic from different times, written for this paper, 450-650 words each. One is from the 20th or 21st century (journalism, travel writing, memoir, an article), the other from the 19th century (a letter, diary, report or essay, in that period’s style). They show different perspectives. Give each an invented writer and a one-line introduction, as the real insert does.',
          },
        ],
        tasks: [
          task(`Q1: "Read again the first part of Source A, [the first paragraph or two]. Choose four statements below which are true." List eight statements A to H about that part, exactly four of them true. The student writes the letters of the four true statements; one mark each. ${NO_LINES}`),
          task('Q2: "You need to refer to Source A and Source B for this question. Use details from both sources. Write a summary of the differences between [two people, places or experiences]."'),
          task('Q3: "You now need to refer only to [Source A or Source B, a named part of it]. How does the writer use language to [describe or convey something]?"'),
          task('Q4: "For this question, you need to refer to the whole of Source A, together with the whole of Source B. Compare how the writers convey their different [attitudes to / perspectives on] [the topic]. In your answer, you could: compare their different [attitudes]; compare the methods the writers use to convey their [attitudes]; support your response with references to both texts."'),
        ],
      },
      {
        label: 'Section B · Writing',
        marks: 40,
        follows: true,
        topics: ['Paper 2 · Viewpoints and perspectives'],
        questions: [40],
        tasks: [
          task('Q5: "‘[A provocative statement on the topic of Section A’s sources]’ Write [an article for a broadsheet newspaper / a letter / the text of a speech / an essay] in which you [explain / argue / persuade the reader of] your point of view on this statement. (24 marks for content and organisation, 16 marks for technical accuracy)"'),
        ],
      },
    ],
    { title: "Writers' viewpoints and perspectives" }
  ),
];
const AQA_ENGLISH_LITERATURE = [
  paper(
    'Paper 1',
    64,
    105,
    [
      {
        label: 'Section A · Shakespeare',
        marks: 34,
        choose: {
          key: 'shakespeare',
          label: 'Shakespeare play',
          count: 1,
          options: [
            'Macbeth',
            'Romeo and Juliet',
            'The Tempest',
            'The Merchant of Venice',
            'Much Ado About Nothing',
            'Julius Caesar',
          ],
        },
        // 30 marks plus 4 for spelling, punctuation and grammar.
        questions: [34],
        given: [{ kind: 'extract', lines: [20, 40] }],
        tasks: [AQA_LIT_EXTRACT('Shakespeare', 'play')],
      },
      {
        label: 'Section B · The 19th-century novel',
        marks: 30,
        choose: {
          key: 'novel',
          label: '19th-century novel',
          count: 1,
          options: [
            'Dr Jekyll and Mr Hyde',
            'A Christmas Carol',
            'Great Expectations',
            'Jane Eyre',
            'Frankenstein',
            'Pride and Prejudice',
            'The Sign of Four',
          ],
        },
        questions: [30],
        given: [{ kind: 'extract', words: [280, 480] }],
        tasks: [AQA_LIT_EXTRACT('[the novelist, by surname]', 'novel')],
      },
    ],
    { title: 'Shakespeare and the 19th-century novel' }
  ),
  paper(
    'Paper 2',
    96,
    135,
    [
      {
        label: 'Section A · Modern texts',
        marks: 34,
        choose: {
          key: 'modern',
          label: 'Modern prose or drama text',
          count: 1,
          // AQA's current twelve; The History Boys, The Curious Incident... and Never Let Me Go
          // were last examined in 2024.
          options: [
            'An Inspector Calls',
            'Blood Brothers',
            'DNA',
            'A Taste of Honey',
            'Princess & The Hustler',
            'Leave Taking',
            'Lord of the Flies',
            'Telling Tales',
            'Animal Farm',
            'Anita and Me',
            'Pigeon English',
            'My Name is Leon',
          ],
        },
        questions: [34],
        tasks: [
          task(
            'One essay from a choice of two on the student’s text, with no extract: "How does [the writer] present [a character, relationship or theme] in [the text]? Write about: [what the character says and does / the ideas the text explores]; how [the writer] presents [it] by the ways [he or she] writes." 30 marks plus 4 for spelling, punctuation and grammar. The text is still in copyright: do not quote it.',
            2
          ),
        ],
      },
      {
        label: 'Section B · Poetry',
        marks: 30,
        choose: {
          key: 'cluster',
          label: 'Anthology cluster',
          count: 1,
          options: ['Love and Relationships poetry', 'Power and Conflict poetry', 'Worlds and Lives poetry'],
        },
        questions: [30],
        given: [{ kind: 'anthology-poem' }],
        tasks: [task('"Compare how poets present [a theme] in ‘[the named poem]’ and in one other poem from ‘[the cluster]’."')],
      },
      {
        label: 'Section C · Unseen poetry',
        marks: 32,
        topics: ['Unseen poetry'],
        questions: [24, 8],
        given: [
          {
            kind: 'unseen',
            brief:
              'Two short unseen poems on one shared theme, written for this paper by two different invented poets, 12-28 lines each, with different speakers and forms. Title each and give its poet.',
          },
        ],
        tasks: [
          task('27.1: "In ‘[the first poem]’, how does the poet present [the speaker’s feelings about the theme]?"'),
          task('27.2: "In both ‘[the first poem]’ and ‘[the second poem]’ the speakers describe [the theme]. What are the similarities and/or differences between the methods the poets use to present these feelings?"'),
        ],
      },
    ],
    { title: 'Modern texts and poetry' }
  ),
];

const AQA_COMBINED_BIOLOGY = [
  paper('Biology Paper 1', 70, 75, [...BIOLOGY_1, PRACTICALS]),
  paper('Biology Paper 2', 70, 75, [...BIOLOGY_2, PRACTICALS]),
];
const AQA_COMBINED_CHEMISTRY = [
  paper('Chemistry Paper 1', 70, 75, CHEMISTRY_1),
  paper('Chemistry Paper 2', 70, 75, CHEMISTRY_2),
];
const AQA_COMBINED_PHYSICS = [
  paper('Physics Paper 1', 70, 75, [...PHYSICS_1, PRACTICALS]),
  paper('Physics Paper 2', 70, 75, ['Forces', 'Waves', 'Magnetism and electromagnetism', PRACTICALS]),
];

export const REAL_PAPERS: Record<string, RealPaper[]> = {
  // ------------------------------------------------------------------ AQA GCSE
  'AQA GCSE Biology': [
    paper('Paper 1', 100, 105, [...BIOLOGY_1, PRACTICALS]),
    paper('Paper 2', 100, 105, [...BIOLOGY_2, PRACTICALS]),
  ],
  'AQA GCSE Chemistry': [paper('Paper 1', 100, 105, CHEMISTRY_1), paper('Paper 2', 100, 105, CHEMISTRY_2)],
  'AQA GCSE Physics': [
    paper('Paper 1', 100, 105, [...PHYSICS_1, PRACTICALS]),
    paper('Paper 2', 100, 105, ['Forces', 'Waves', 'Magnetism and electromagnetism', 'Space physics', PRACTICALS]),
  ],
  'AQA GCSE Combined Science: Trilogy (Biology)': AQA_COMBINED_BIOLOGY,
  'AQA GCSE Combined Science: Trilogy (Chemistry)': AQA_COMBINED_CHEMISTRY,
  'AQA GCSE Combined Science: Trilogy (Physics)': AQA_COMBINED_PHYSICS,
  'AQA GCSE Mathematics': [
    paper('Paper 1', 80, 90, GCSE_MATHS, { title: 'Non-calculator', note: NON_CALCULATOR }),
    paper('Paper 2', 80, 90, GCSE_MATHS, { title: 'Calculator' }),
    paper('Paper 3', 80, 90, GCSE_MATHS, { title: 'Calculator' }),
  ],
  'AQA GCSE English Language': AQA_ENGLISH_LANGUAGE,
  'AQA GCSE English Literature': AQA_ENGLISH_LITERATURE,
  'AQA GCSE History': [
    paper(
      'Paper 1',
      84,
      120,
      [
        {
          label: 'Section A · Period study',
          marks: 40,
          choose: {
            key: 'period',
            label: 'Period study',
            count: 1,
            options: [
              'America, 1840–1895: Expansion and consolidation',
              'Germany, 1890–1945: Democracy and dictatorship',
              'Russia, 1894–1945: Tsardom and communism',
              'America, 1920–1973: Opportunity and inequality',
            ],
          },
          questions: [4, 4, 8, 4, 8, 12],
        },
        {
          label: 'Section B · Wider world depth study',
          marks: 44,
          choose: {
            key: 'wider-world',
            label: 'Wider world depth study',
            count: 1,
            options: [
              'Conflict and Tension: The First World War, 1894–1918',
              'Conflict and Tension: The Inter-war Years, 1918–1939',
              'Conflict and Tension Between East and West, 1945–1972',
              'Conflict and Tension in Asia, 1950–1975',
              'Conflict and Tension in the Gulf and Afghanistan, 1990–2009',
            ],
          },
          // The last is 16 marks plus 4 for spelling, punctuation and grammar.
          questions: [4, 12, 8, 20],
        },
      ],
      { title: 'Understanding the modern world' }
    ),
    paper(
      'Paper 2',
      84,
      120,
      [
        {
          label: 'Section A · Thematic study',
          marks: 44,
          choose: {
            key: 'thematic',
            label: 'Thematic study',
            count: 1,
            options: [
              'Britain: Health and the People c1000–present',
              'Britain: Power and the People c1170–present',
              'Britain: Migration, Empires and the People',
            ],
          },
          questions: [8, 8, 8, 20],
        },
        {
          label: 'Section B · British depth study',
          marks: 40,
          choose: {
            key: 'british-depth',
            label: 'British depth study',
            count: 1,
            options: [
              'Norman England, c1066–c1100',
              'Medieval England: The Reign of Edward I, 1272–1307',
              'Elizabethan England, c1568–1603',
              'Restoration England, 1660–1685',
            ],
          },
          questions: [8, 8, 8, 16],
        },
      ],
      { title: 'Shaping the nation' }
    ),
  ],
  'AQA GCSE Geography': [
    paper(
      'Paper 1',
      88,
      90,
      [
        {
          label: 'Section A · The challenge of natural hazards',
          marks: 33,
          topics: ['The challenge of natural hazards', 'Tectonic hazards', 'Weather hazards', 'Climate change'],
        },
        {
          label: 'Section B · The living world',
          marks: 25,
          topics: ['The living world'],
          choose: { key: 'living-world', label: 'Living world option', count: 1, options: ['Hot deserts', 'Cold environments'] },
        },
        {
          label: 'Section C · Physical landscapes in the UK',
          marks: 30,
          topics: ['UK physical landscapes'],
          choose: {
            key: 'landscapes',
            label: 'Two UK landscapes',
            count: 2,
            options: ['Coastal landscapes in the UK', 'River landscapes in the UK', 'Glacial landscapes in the UK'],
          },
        },
      ],
      { title: 'Living with the physical environment' }
    ),
    paper(
      'Paper 2',
      88,
      90,
      [
        { label: 'Section A · Urban issues and challenges', marks: 33, topics: ['Urban issues and challenges'] },
        { label: 'Section B · The changing economic world', marks: 30, topics: ['The changing economic world'] },
        {
          label: 'Section C · The challenge of resource management',
          marks: 25,
          topics: ['Resource management'],
          choose: {
            key: 'resource',
            label: 'Resource option',
            count: 1,
            options: ['Food resource management', 'Water resource management', 'Energy resource management'],
          },
        },
      ],
      { title: 'Challenges in the human environment' }
    ),
    // 1 hour 30 minutes since summer 2024 (it was 1 hour 15).
    paper('Paper 3', 76, 90, ['Fieldwork', 'Geographical skills'], {
      title: 'Geographical applications',
      note:
        'The real paper sets its issue evaluation on a pre-release resource booklet. Instead, include ' +
        'the resources each question needs within the question itself.',
    }),
  ],
  'AQA GCSE Economics': [
    paper(
      'Paper 1',
      80,
      105,
      [
        'Economic foundations',
        'Resource allocation',
        'Demand and supply',
        'Markets',
        'Market failure',
        'Government intervention',
      ],
      { title: 'How markets work' }
    ),
    paper('Paper 2', 80, 105, ['The national economy', 'Inflation', 'Unemployment', 'International trade'], {
      title: 'How the economy works',
    }),
  ],
  'AQA GCSE Psychology': [
    paper('Paper 1', 100, 105, ['Memory', 'Perception', 'Development', 'Research methods'], {
      title: 'Cognition and behaviour',
    }),
    paper(
      'Paper 2',
      100,
      105,
      ['Social influence', 'Language, thought and communication', 'Brain and neuropsychology', 'Psychological problems'],
      { title: 'Social context and behaviour' }
    ),
  ],
  'AQA GCSE Business': [
    paper(
      'Paper 1',
      90,
      105,
      [
        'Business activity',
        'Enterprise and entrepreneurship',
        'Business growth',
        'External influences',
        'Operations',
        'Human resources',
      ],
      { title: 'Influences of operations and HRM on business activity' }
    ),
    paper(
      'Paper 2',
      90,
      105,
      ['Business activity', 'Enterprise and entrepreneurship', 'Business growth', 'External influences', 'Marketing', 'Finance'],
      { title: 'Influences of marketing and finance on business activity' }
    ),
  ],
  'AQA GCSE Computer Science': [
    paper('Paper 1', 90, 120, ['Algorithms', 'Programming fundamentals'], {
      title: 'Computational thinking and programming skills',
    }),
    paper(
      'Paper 2',
      90,
      105,
      [
        'Data representation',
        'Computer systems',
        'Boolean logic',
        'Networks',
        'Cyber security',
        'Databases',
        'Ethical, legal and environmental impacts',
      ],
      { title: 'Computing concepts' }
    ),
  ],

  // --------------------------------------------------------------- AQA A-Level
  'AQA A-Level Biology': [
    paper('Paper 1', 91, 120, ['Biological molecules', 'Cells', 'Exchange and transport', 'Genetic information', 'Practical skills']),
    paper('Paper 2', 91, 120, [
      'Energy transfers',
      'Organisms respond to change',
      'Genetics, populations and evolution',
      'Gene expression',
      'Practical skills',
    ]),
    paper('Paper 3', 78, 120, [
      {
        marks: 53,
        topics: [
          'Biological molecules',
          'Cells',
          'Exchange and transport',
          'Genetic information',
          'Energy transfers',
          'Organisms respond to change',
          'Genetics, populations and evolution',
          'Gene expression',
          'Practical skills',
        ],
      },
      {
        label: 'Essay',
        marks: 25,
        topics: [
          'Biological molecules',
          'Cells',
          'Exchange and transport',
          'Genetic information',
          'Energy transfers',
          'Organisms respond to change',
          'Genetics, populations and evolution',
          'Gene expression',
        ],
        questions: [25],
      },
    ]),
  ],
  'AQA A-Level Chemistry': [
    paper('Paper 1', 105, 120, [
      'Atomic structure',
      'Amount of substance',
      'Bonding',
      'Energetics',
      'Equilibria',
      'Redox',
      'Inorganic chemistry',
      'Practical skills',
    ], { title: 'Inorganic and physical chemistry' }),
    paper('Paper 2', 105, 120, [
      'Amount of substance',
      'Bonding',
      'Energetics',
      'Kinetics',
      'Equilibria',
      'Organic chemistry',
      'Spectroscopy',
      'Practical skills',
    ], { title: 'Organic and physical chemistry' }),
    paper('Paper 3', 90, 120, [
      'Atomic structure',
      'Amount of substance',
      'Bonding',
      'Energetics',
      'Kinetics',
      'Equilibria',
      'Redox',
      'Inorganic chemistry',
      'Organic chemistry',
      'Spectroscopy',
      'Practical skills',
    ]),
  ],
  'AQA A-Level Physics': [
    paper('Paper 1', 85, 120, [
      'Measurements and errors',
      'Particles and radiation',
      'Waves',
      'Mechanics and materials',
      'Electricity',
      'Further mechanics',
    ]),
    paper('Paper 2', 85, 120, ['Thermal physics', 'Fields', 'Nuclear physics']),
    paper('Paper 3', 80, 120, [
      { label: 'Section A · Practical skills and data analysis', marks: 45, topics: ['Measurements and errors'] },
      {
        label: 'Section B · Option',
        marks: 35,
        choose: {
          key: 'option',
          label: 'Option topic',
          count: 1,
          options: ['Astrophysics', 'Medical physics', 'Engineering physics', 'Turning points in physics', 'Electronics'],
        },
      },
    ]),
  ],
  'AQA A-Level Mathematics': [
    paper('Paper 1', 100, 120, PURE, { title: 'Pure' }),
    paper(
      'Paper 2',
      100,
      120,
      [
        { label: 'Section A · Pure', marks: 50, topics: PURE },
        { label: 'Section B · Mechanics', marks: 50, topics: ['Mechanics'] },
      ],
      { title: 'Pure and mechanics' }
    ),
    paper(
      'Paper 3',
      100,
      120,
      [
        { label: 'Section A · Pure', marks: 50, topics: PURE },
        { label: 'Section B · Statistics', marks: 50, topics: ['Statistics'] },
      ],
      { title: 'Pure and statistics' }
    ),
  ],
  'AQA A-Level English Language': [
    paper(
      'Paper 1',
      100,
      150,
      [
        {
          label: 'Section A · Textual variations and representations',
          marks: 70,
          topics: ['Language levels', 'Meanings and representations'],
          questions: [25, 25, 20],
          given: [
            {
              kind: 'unseen',
              brief:
                'Text A and Text B: two texts linked by topic or theme, written for this paper, 350-550 words each. Text A is contemporary (an article, web page, advert, leaflet or transcript of speech); Text B is older (19th or early 20th century, in that period’s style). Give each a one-line description of its source, audience and date, as the real insert does. A transcript uses (.) for a micro-pause and (2) for a pause in seconds.',
            },
          ],
          tasks: [
            task('Q1: "Analyse how Text A uses language to create meanings and representations."'),
            task('Q2: "Analyse how Text B uses language to create meanings and representations."'),
            task('Q3: "Explore the similarities and differences in the ways that Text A and Text B use language."'),
          ],
        },
        {
          label: "Section B · Children's language development",
          marks: 30,
          topics: ['Child language development'],
          questions: [30],
          given: [
            {
              kind: 'unseen',
              brief:
                'Data for Question 4 and Data for Question 5, written for this paper. Each is child language data with a line of context (the child’s age, who else is present, what is happening): one a transcript of a child aged 1-5 talking with a caregiver, with a transcription key; the other spoken, written or multimodal data from a child aged 4-11, such as a piece of a child’s writing with the child’s spelling kept.',
            },
          ],
          tasks: [
            task(
              'Question 4 or Question 5, one from a choice of two, each on its own data: "[A claim about how children acquire language, e.g. ‘Children learn language by imitating the adults around them.’] Referring to the data for this question and to relevant ideas from language study, evaluate this idea."',
              2
            ),
          ],
        },
      ],
      { title: 'Language, the individual and society' }
    ),
    paper(
      'Paper 2',
      100,
      150,
      [
        {
          label: 'Section A · Diversity and change',
          marks: 30,
          topics: ['Language diversity', 'Language change'],
          questions: [30],
          tasks: [
            task(
              'Question 1 or Question 2, one from a choice of two, no data: Question 1 an evaluative essay on language diversity, Question 2 on language change. Each: "[A claim, e.g. ‘The way people speak is determined by their social group.’] Refer to relevant ideas from language study and your own examples, and evaluate this view."',
              2
            ),
          ],
        },
        {
          label: 'Section B · Language discourses',
          marks: 70,
          topics: ['Language discourses'],
          questions: [40, 30],
          given: [
            {
              kind: 'unseen',
              brief:
                'Text A and Text B: two texts about one language issue linked to diversity and change (e.g. accents in schools, text speak, ‘correct’ English), written for this paper, 400-600 words each, taking different views. For example a newspaper opinion column and an online article or blog with readers’ comments. Give each a one-line description of its source.',
            },
          ],
          tasks: [
            task('Q3: "Analyse how language is used in Text A and Text B to present views about [the issue]. In your answer you should: examine any similarities and differences you find between the two texts; explore how effectively the texts present their views."'),
            task('Q4: "Write an opinion article about [the issue] in which you assess the ideas and issues raised in Text A and Text B and argue your own views."'),
          ],
        },
      ],
      { title: 'Language diversity and change' }
    ),
  ],
  'AQA A-Level History': [
    paper(
      'Component 1',
      80,
      150,
      [
        {
          marks: 80,
          choose: {
            key: 'breadth',
            label: 'Breadth study',
            count: 1,
            // 1A-1L; AQA has no 1I.
            options: OPTIONS('AQA A-Level History', '1').sort(),
          },
          // An interpretations question, then two essays from a choice of three.
          questions: [30, 25, 25],
        },
      ],
      { title: 'Breadth study' }
    ),
    paper(
      'Component 2',
      80,
      150,
      [
        {
          marks: 80,
          choose: {
            key: 'depth',
            label: 'Depth study',
            count: 1,
            // 2A-2T; AQA has no 2I.
            options: OPTIONS('AQA A-Level History', '2').sort(),
          },
          // A sources question, then two essays from a choice of three.
          questions: [30, 25, 25],
        },
      ],
      { title: 'Depth study' }
    ),
  ],
  'AQA A-Level Geography': [
    paper(
      'Paper 1',
      120,
      150,
      [
        { label: 'Section A · Water and carbon cycles', marks: 36, topics: ['Water and carbon cycles'] },
        {
          label: 'Section B · Landscape systems',
          marks: 36,
          choose: {
            key: 'landscape',
            label: 'Landscape system',
            count: 1,
            options: ['Hot desert systems and landscapes', 'Coastal systems and landscapes', 'Glacial systems and landscapes'],
          },
        },
        {
          label: 'Section C · Hazards or ecosystems',
          marks: 48,
          choose: { key: 'physical-option', label: 'Physical option', count: 1, options: ['Hazards', 'Ecosystems under stress'] },
        },
      ],
      { title: 'Physical geography' }
    ),
    paper(
      'Paper 2',
      120,
      150,
      [
        { label: 'Section A · Global systems and global governance', marks: 36, topics: ['Global systems and governance'] },
        { label: 'Section B · Changing places', marks: 36, topics: ['Changing places'] },
        {
          label: 'Section C · Human option',
          marks: 48,
          choose: {
            key: 'human-option',
            label: 'Human option',
            count: 1,
            options: ['Contemporary urban environments', 'Population and the environment', 'Resource security'],
          },
        },
      ],
      { title: 'Human geography' }
    ),
  ],
  'AQA A-Level Economics': [
    paper(
      'Paper 1',
      80,
      120,
      ['Individuals, firms, markets and market failure', 'Business behaviour', 'Labour markets'],
      { title: 'Markets and market failure' }
    ),
    paper(
      'Paper 2',
      80,
      120,
      ['The national economy', 'Financial markets', 'Macroeconomic policy', 'International economics', 'Development economics'],
      { title: 'National and international economy' }
    ),
    paper(
      'Paper 3',
      80,
      120,
      [
        'Individuals, firms, markets and market failure',
        'The national economy',
        'Business behaviour',
        'Labour markets',
        'Financial markets',
        'Macroeconomic policy',
        'International economics',
        'Development economics',
      ],
      { title: 'Economic principles and issues' }
    ),
  ],
  'AQA A-Level Business': [1, 2, 3].map((n) =>
    paper('Paper ' + n, 100, 120, [
      'What is business',
      'Managers, leadership and decision making',
      'Marketing performance',
      'Operational performance',
      'Financial performance',
      'Human resource performance',
      'Strategic positioning',
      'Strategic methods',
      'Managing strategic change',
    ])
  ),
  'AQA A-Level Computer Science': [
    paper('Paper 1', 100, 150, ['Programming', 'Data structures', 'Algorithms', 'Theory of computation'], {
      title: 'On-screen exam',
      note:
        'The real paper is sat on screen against a pre-released skeleton program. Instead, make every ' +
        'question self-contained, giving any code it needs in the question.',
    }),
    paper(
      'Paper 2',
      100,
      150,
      [
        'Data representation',
        'Computer systems',
        'Computer organisation and architecture',
        'Communication and networking',
        'Databases',
        'Functional programming',
      ],
      { title: 'Written exam' }
    ),
  ],

  'AQA A-Level Psychology': [
    paper(
      'Paper 1',
      96,
      120,
      ['Social influence', 'Memory', 'Attachment', 'Psychopathology'].map((topic, i) => ({
        label: 'Section ' + 'ABCD'[i] + ' · ' + topic,
        marks: 24,
        topics: [topic],
      })),
      { title: 'Introductory topics in psychology' }
    ),
    paper(
      'Paper 2',
      96,
      120,
      [
        { label: 'Section A · Approaches', marks: 24, topics: ['Approaches'] },
        { label: 'Section B · Biopsychology', marks: 24, topics: ['Biopsychology'] },
        { label: 'Section C · Research methods', marks: 48, topics: ['Research methods'] },
      ],
      { title: 'Psychology in context' }
    ),
    paper(
      'Paper 3',
      96,
      120,
      [
        { label: 'Section A · Issues and debates', marks: 24, topics: ['Issues and debates'] },
        {
          label: 'Section B',
          marks: 24,
          choose: choose('option-b', 'Option from Section B', 1, ['Relationships', 'Gender', 'Cognition and development']),
        },
        {
          label: 'Section C',
          marks: 24,
          choose: choose('option-c', 'Option from Section C', 1, ['Schizophrenia', 'Eating behaviour', 'Stress']),
        },
        {
          label: 'Section D',
          marks: 24,
          choose: choose('option-d', 'Option from Section D', 1, ['Aggression', 'Forensic psychology', 'Addiction']),
        },
      ],
      { title: 'Issues and options in psychology' }
    ),
  ],
  'AQA A-Level English Literature A': [
    paper(
      'Paper 1',
      75,
      180,
      [
        {
          label: 'Section A · Shakespeare',
          marks: 25,
          choose: choose('shakespeare', 'Shakespeare play', 1, [
            'Othello',
            'The Taming of the Shrew',
            'Measure for Measure',
            "The Winter's Tale",
          ]),
          questions: [25],
          given: [{ kind: 'extract', lines: [30, 45] }],
          tasks: [
            task('Name the act and scene the extract comes from. Then: "Explore the significance of [an aspect of love] in this extract in relation to the play as a whole. In your answer you need to analyse closely Shakespeare’s authorial methods and make relevant reference to other parts of the play." Closed book.'),
          ],
        },
        {
          label: 'Section B · Unseen poetry',
          marks: 25,
          topics: ['Unseen poetry'],
          questions: [25],
          given: [
            {
              kind: 'unseen',
              brief:
                'Two unseen poems about love, written for this paper by two different invented poets, 14-30 lines each: one in a pre-1900 style and one modern. Title each and give its poet and an invented date.',
            },
          ],
          tasks: [task('"Compare the methods the poets use to present ideas about [an aspect of love] in these two poems."')],
        },
        {
          label: 'Section C · Comparing prose and poetry',
          marks: 25,
          choose: [
            choose('prose', 'Prose text', 1, [
              'Persuasion',
              'Jane Eyre',
              'Wuthering Heights',
              'The Awakening',
              "Tess of the D'Urbervilles",
              'The Great Gatsby',
              'A Room with a View',
              'The Go-Between',
              'Rebecca',
              'Atonement',
              'The Island of Missing Trees',
            ]),
            choose('love-poetry', 'Poetry anthology', 1, [
              'Love Poetry through the Ages: pre-1900',
              'Love Poetry through the Ages: post-1900',
            ]),
          ],
          questions: [25],
          tasks: [
            task('One essay, no extract, open book: "Compare how the writers of two texts you have studied present [an aspect of love]. You must write about one prose text and at least two poems." Students have clean copies of their texts.'),
          ],
        },
      ],
      { title: 'Love through the ages' }
    ),
    paper(
      'Paper 2',
      75,
      150,
      [
        {
          label: 'Section A · Set text',
          marks: 25,
          // The core texts of both options: WW1 and its aftermath, then Modern times.
          choose: choose('core', 'Core set text', 1, [
            'Regeneration',
            'Birdsong',
            'Oh! What a Lovely War',
            "Journey's End",
            'Up the Line to Death',
            'Scars Upon My Heart',
            "The Handmaid's Tale",
            'Waterland',
            'Top Girls',
            'A Streetcar Named Desire',
            'Feminine Gospels',
            'Skirrid Hill',
          ]),
          questions: [25],
          tasks: [
            task('One essay on the student’s core set text, open book: "[A critical view of the text, e.g. ‘The novel presents war as ...’] Explore the significance of [the aspect] in [the text]. You must relate your discussion to relevant contextual factors."'),
          ],
        },
        {
          label: 'Section B · Unseen prose',
          marks: 25,
          topics: ['Unseen prose'],
          questions: [25],
          given: [
            {
              kind: 'unseen',
              brief:
                'One unseen prose extract of 500-700 words, written for this paper, from an invented novel, memoir or report set in the period of the student’s option: the First World War and its aftermath if their core text is Regeneration, Birdsong, Oh! What a Lovely War, Journey’s End, Up the Line to Death or Scars Upon My Heart; otherwise modern times, 1945 to the present. Introduce it in one line with an invented author and date.',
            },
          ],
          tasks: [
            task('"Explore the significance of this extract in presenting [an aspect of the period, e.g. the effects of war on those at home]. Remember to include in your answer relevant comment on the ways the author has shaped meanings."'),
          ],
        },
        {
          label: 'Section C · Comparing two texts',
          marks: 25,
          choose: choose('comparative', 'Two comparative texts', 2, [
            'Life Class',
            'A Long, Long Way',
            'The First Casualty',
            'Goodbye to All That',
            'A Farewell to Arms',
            'Strange Meeting',
            'Wake',
            'All Quiet on the Western Front',
            'The Return of the Soldier',
            'The Accrington Pals',
            'Blackadder Goes Forth',
            'My Boy Jack',
            'The Wipers Times',
            'The Penguin Book of First World War Poetry',
            'The Oxford Book of War Poetry',
            'The War Poems of Wilfred Owen',
            'Mr Loverman',
            'Spies',
            "One Flew Over the Cuckoo's Nest",
            'The God of Small Things',
            'The Help',
            'The Color Purple',
            'Oranges are not the Only Fruit',
            'Revolutionary Road',
            'Translations',
            'All My Sons',
            "Our Country's Good",
            'Cat on a Hot Tin Roof',
            'Tony Harrison: Selected Poems',
            'Seamus Heaney: New Selected Poems 1966–1987',
            'Birthday Letters',
            'Ariel',
          ]),
          questions: [25],
          tasks: [
            task('One essay linking the student’s two comparative texts, open book: "[A critical view of the option’s theme] Compare the significance of [the theme] in two texts you have studied. You must write about one prose text and one poetry text, at least one of which must be pre-1900" — keep to the option’s own rule: one prose text and one drama or poetry text.'),
          ],
        },
      ],
      { title: 'Texts in shared contexts' }
    ),
  ],
  'AQA A-Level English Literature B': [
    paper(
      'Paper 1',
      75,
      150,
      [
        {
          label: 'Sections A and B · Shakespeare',
          marks: 50,
          choose: choose('shakespeare', 'Shakespeare play', 1, ['Othello', 'King Lear', 'The Taming of the Shrew', 'Twelfth Night']),
          // A passage-based question, then an essay on the whole play.
          questions: [25, 25],
          given: [{ kind: 'extract', lines: [30, 45] }],
          tasks: [
            task('Section A, on the extract: name the act and scene, then: "Explore the significance of [an aspect of tragedy or comedy] in this extract. Remember to include in your answer relevant detailed analysis of the ways that Shakespeare has shaped meanings." Closed book.'),
            task('Section B, an essay on the whole play, no extract: "‘[A critical view of the play]’ To what extent do you agree with this view? Remember to include in your answer relevant detailed exploration of Shakespeare’s dramatic methods."'),
          ],
        },
        {
          label: 'Section C · Two further texts',
          marks: 25,
          choose: choose('genre-texts', 'Two further texts', 2, [
            'The Great Gatsby',
            "Tess of the D'Urbervilles",
            'Keats: Lamia, Isabella, La Belle Dame Sans Merci and The Eve of St. Agnes',
            'Death of a Salesman',
            'Richard II',
            'Tragedy poetry anthology',
            'Emma',
            "The Nun's Priest's Tale",
            'She Stoops to Conquer',
            'Small Island',
            'The Importance of Being Earnest',
            'Comedy poetry anthology',
          ]),
          questions: [25],
          tasks: [
            task('Section C, an essay linking two texts, no extract: "‘[A view of tragedy or comedy]’ Explore the significance of [the aspect] in two other texts you have studied. Remember to include in your answer relevant detailed exploration of the authors’ dramatic and/or literary methods." One text must be pre-1900.'),
          ],
        },
      ],
      { title: 'Literary genres' }
    ),
    paper(
      'Paper 2',
      75,
      150,
      [
        {
          label: 'Section A · Unseen passage',
          marks: 25,
          topics: ['Unseen passage'],
          questions: [25],
          given: [
            {
              kind: 'unseen',
              brief:
                'One unseen passage of 600-800 words, written for this paper, in the genre of the student’s option: crime writing if their set texts are crime texts (When Will There Be Good News?, The Murder of Roger Ackroyd, The Rime of the Ancient Mariner, the crime poems, Oliver Twist, Brighton Rock, Atonement, Hamlet), otherwise political and social protest writing. Introduce it in one line with an invented author and date.',
            },
          ],
          tasks: [
            task('"Explore the significance of the elements of [crime | political and social protest] writing in this extract. Remember to include in your answer relevant analysis of the ways that the author has shaped meanings."'),
          ],
        },
        {
          label: 'Sections B and C · Set texts',
          marks: 50,
          choose: choose('genre-set-texts', 'Three set texts', 3, [
            'When Will There Be Good News?',
            'The Murder of Roger Ackroyd',
            'The Rime of the Ancient Mariner',
            'Crabbe, Browning and Wilde: crime poems',
            'Oliver Twist',
            'Brighton Rock',
            'Atonement',
            'Hamlet',
            'Kala',
            "The Handmaid's Tale",
            'Songs of Innocence and of Experience',
            'Harvest',
            'Hard Times',
            'Brotherless Night',
            'Tony Harrison: Selected Poems',
            'The Kite Runner',
            "A Doll's House",
            'Henry IV Part I',
          ]),
          // An essay on one set text, then an essay connecting the other two.
          questions: [25, 25],
          tasks: [
            task('Section B, an essay on one of the student’s set texts, open book: "‘[A critical view of the text’s crime or protest elements]’ To what extent do you agree with this view? Remember to include in your answer relevant detailed exploration of the author’s methods." Name no text: one question is set on each set text, so write it to fit whichever text the student chose.'),
            task('Section C, an essay connecting two other texts, one of them poetry: "[A view of the genre, e.g. ‘Crime writing is more concerned with order than justice.’] Explore the significance of [the aspect] in two texts you have studied. You must write about one poetry and one prose text, at least one of which must be pre-1900."'),
          ],
        },
      ],
      { title: 'Texts and genres' }
    ),
  ],

  // ----------------------------------------------------- Maths at Edexcel and OCR
  // Every board's seeded topics for GCSE and A-Level Maths are the DfE's shared content
  // strands, so these do not wait for the Edexcel/OCR re-seed.
  'Edexcel GCSE Mathematics': [
    paper('Paper 1', 80, 90, GCSE_MATHS, { title: 'Non-calculator', note: NON_CALCULATOR }),
    paper('Paper 2', 80, 90, GCSE_MATHS, { title: 'Calculator' }),
    paper('Paper 3', 80, 90, GCSE_MATHS, { title: 'Calculator' }),
  ],
  'OCR GCSE Mathematics': [
    paper('Paper 1', 100, 90, GCSE_MATHS, { higherName: 'Paper 4', title: 'Calculator' }),
    paper('Paper 2', 100, 90, GCSE_MATHS, { higherName: 'Paper 5', title: 'Non-calculator', note: NON_CALCULATOR }),
    paper('Paper 3', 100, 90, GCSE_MATHS, { higherName: 'Paper 6', title: 'Calculator' }),
  ],
  'Edexcel A-Level Mathematics': [
    paper('Paper 1', 100, 120, PURE, { title: 'Pure Mathematics 1' }),
    paper('Paper 2', 100, 120, PURE, { title: 'Pure Mathematics 2' }),
    paper(
      'Paper 3',
      100,
      120,
      [
        { label: 'Section A · Statistics', marks: 50, topics: ['Statistics'] },
        { label: 'Section B · Mechanics', marks: 50, topics: ['Mechanics'] },
      ],
      { title: 'Statistics and Mechanics' }
    ),
  ],
  'OCR A-Level Mathematics A': [
    paper('Paper 1', 100, 120, PURE, { title: 'Pure Mathematics' }),
    paper(
      'Paper 2',
      100,
      120,
      [
        { label: 'Section A · Pure Mathematics', marks: 50, topics: PURE },
        { label: 'Section B · Statistics', marks: 50, topics: ['Statistics'] },
      ],
      { title: 'Pure Mathematics and Statistics' }
    ),
    paper(
      'Paper 3',
      100,
      120,
      [
        { label: 'Section A · Pure Mathematics', marks: 50, topics: PURE },
        { label: 'Section B · Mechanics', marks: 50, topics: ['Mechanics'] },
      ],
      { title: 'Pure Mathematics and Mechanics' }
    ),
  ],
  'OCR A-Level Mathematics B (MEI)': [
    paper('Paper 1', 100, 120, [...PURE, 'Mechanics'], { title: 'Pure Mathematics and Mechanics' }),
    paper('Paper 2', 100, 120, [...PURE, 'Statistics'], { title: 'Pure Mathematics and Statistics' }),
    paper('Paper 3', 75, 120, PURE, {
      title: 'Pure Mathematics and Comprehension',
      note:
        'The real paper ends with a comprehension task on a pre-released article. Instead, include ' +
        'any passage a question needs within the question itself.',
    }),
  ],
  ...edexcelPapers(),
  ...ocrPapers(),
  ...LANGUAGE_PAPERS,
};

/** A tiered course whose Foundation papers differ from its Higher ones in more than their name. */
const FOUNDATION_PAPERS: Record<string, RealPaper[]> = LANGUAGE_FOUNDATION_PAPERS;

/** Papers of a course that a mock cannot sit (a language's Speaking), counted in its `papers`. */
export const NOT_SAT: Record<string, { name: string; title: string }[]> = Object.fromEntries(
  Object.entries(LANGUAGE_NOT_SAT).map(([spec, paper]) => [spec, [paper]])
);

// ------------------------------------------------- Edexcel and OCR, re-seeded courses
// Topic names come from src/lib/curriculum/boardTopics.ts, by the board's own topic number.

function edexcelPapers(): Record<string, RealPaper[]> {
  const bio = 'Edexcel GCSE Biology';
  const chem = 'Edexcel GCSE Chemistry';
  const phys = 'Edexcel GCSE Physics';
  const cChem = 'Edexcel GCSE Combined Science (Chemistry)';
  const cPhys = 'Edexcel GCSE Combined Science (Physics)';
  const bioA = 'Edexcel A-Level Biology A';
  const bioB = 'Edexcel A-Level Biology B';
  const alChem = 'Edexcel A-Level Chemistry';
  const alPhys = 'Edexcel A-Level Physics';
  const econA = 'Edexcel A-Level Economics A';
  const econB = 'Edexcel A-Level Economics B';
  const business = 'Edexcel A-Level Business';
  return {
    [bio]: [paper('Paper 1', 100, 105, T(bio, ...span(1, 5))), paper('Paper 2', 100, 105, T(bio, 1, ...span(6, 9)))],
    [chem]: [paper('Paper 1', 100, 105, T(chem, ...span(1, 5))), paper('Paper 2', 100, 105, T(chem, 1, ...span(6, 9)))],
    [phys]: [paper('Paper 1', 100, 105, T(phys, ...span(1, 7))), paper('Paper 2', 100, 105, T(phys, 1, ...span(8, 15)))],
    'Edexcel GCSE Combined Science (Biology)': [
      paper('Paper 1', 60, 70, T(bio, ...span(1, 5))),
      paper('Paper 2', 60, 70, T(bio, 1, ...span(6, 9))),
    ],
    [cChem]: [
      paper('Paper 3', 60, 70, T(cChem, 1, 2, 3, 4)),
      paper('Paper 4', 60, 70, T(cChem, 1, 5, 6, 7)),
    ],
    [cPhys]: [
      paper('Paper 5', 60, 70, T(cPhys, ...span(1, 6))),
      paper('Paper 6', 60, 70, T(cPhys, 1, ...span(7, 13))),
    ],
    'Edexcel GCSE Geography A': [
      paper(
        'Paper 1',
        94,
        90,
        [
          {
            marks: 94,
            topics: [
              'The changing landscapes of the UK',
              'Weather hazards and climate change',
              'Ecosystems, biodiversity and management',
              'Geographical skills',
            ],
            choose: choose('landscapes', 'Two UK landscapes', 2, [
              'Coastal landscapes and processes',
              'River landscapes and processes',
              'Glaciated upland landscapes and processes',
            ]),
          },
        ],
        { title: 'The physical environment' }
      ),
      paper(
        'Paper 2',
        94,
        90,
        [
          {
            marks: 94,
            topics: ['Changing cities', 'Global development', 'Resource management', 'Geographical skills'],
            choose: choose('resource', 'Resource option', 1, ['Energy resource management', 'Water resource management']),
          },
        ],
        { title: 'The human environment' }
      ),
      paper(
        'Paper 3',
        64,
        90,
        ['Geographical investigations: fieldwork', 'Geographical investigations: UK challenges', 'Geographical skills'],
        { title: 'Geographical investigations: fieldwork and UK challenges' }
      ),
    ],
    'Edexcel GCSE Geography B': [
      paper(
        'Paper 1',
        94,
        90,
        ['Hazardous Earth', 'Development dynamics', 'Challenges of an urbanising world', 'Geographical skills'],
        { title: 'Global geographical issues' }
      ),
      paper(
        'Paper 2',
        94,
        90,
        [
          "The UK's evolving physical landscape",
          'Coastal change and conflict',
          'River processes and pressures',
          "The UK's evolving human landscape",
          'Geographical investigations: fieldwork',
          'Geographical skills',
        ],
        { title: 'UK geographical issues' }
      ),
      paper(
        'Paper 3',
        64,
        90,
        ['People and the biosphere', 'Forests under threat', 'Consuming energy resources', 'Geographical skills'],
        { title: 'People and environment issues: making geographical decisions', note: PRE_RELEASE }
      ),
    ],
    'Edexcel GCSE Psychology': [
      paper(
        'Paper 1',
        98,
        105,
        ['Development', 'Memory', 'Psychological problems', 'The brain and neuropsychology', 'Social influence', 'Research methods']
      ),
      paper('Paper 2', 79, 80, [
        {
          marks: 79,
          topics: ['Research methods'],
          choose: choose('psychology-options', 'Two option topics', 2, [
            'Criminal psychology',
            'The self',
            'Perception',
            'Sleep and dreaming',
            'Language, thought and communication',
          ]),
        },
      ]),
    ],
    'Edexcel GCSE Business': [
      paper('Paper 1', 90, 105, T('Edexcel GCSE Business', ...span(1, 5)), { title: 'Investigating small business' }),
      paper('Paper 2', 90, 105, T('Edexcel GCSE Business', ...span(6, 10)), { title: 'Building a business' }),
    ],
    'Edexcel GCSE Computer Science': [
      paper('Paper 1', 75, 90, T('Edexcel GCSE Computer Science', ...span(1, 5)), {
        title: 'Principles of computer science',
      }),
      paper('Paper 2', 75, 120, T('Edexcel GCSE Computer Science', 6, 1), {
        title: 'Application of computational thinking',
        note:
          'The real paper is sat on screen in Python. Instead, make every question self-contained, ' +
          'giving any code it needs in the question.',
      }),
    ],
    // 1 hour 20, 1 hour 50 and 1 hour 30 in Pearson's current specification.
    'Edexcel GCSE History': [
      paper(
        'Paper 1',
        52,
        80,
        [
          {
            marks: 52,
            choose: choose('thematic', 'Thematic study and historic environment', 1, [
              'Crime and Punishment in Britain, c1000–present',
              'Medicine in Britain, c1250–present',
              'Warfare and British Society, c1250–present',
              'Migrants in Britain, c800–present',
            ]),
            // Historic environment 4, 8, 4; then the thematic study 4, 12 and 16 + 4 for SPaG.
            questions: [4, 8, 4, 4, 12, 20],
          },
        ],
        { title: 'Thematic study and historic environment' }
      ),
      paper(
        'Paper 2',
        64,
        110,
        [
          {
            label: 'Section A · Period study',
            marks: 32,
            choose: choose('period', 'Period study', 1, [
              "Spain and the 'New World', c1490–c1555",
              'British America, 1713–83: Empire and Revolution',
              'The American West, c1835–c1895',
              'Superpower Relations and the Cold War, 1941–91',
              'Conflict in the Middle East, 1945–95',
            ]),
            questions: [8, 8, 16],
          },
          {
            label: 'Section B · British depth study',
            marks: 32,
            choose: choose('british-depth', 'British depth study', 1, [
              'Anglo-Saxon and Norman England, c1060–88',
              'The Reigns of King Richard I and King John, 1189–1216',
              'Henry VIII and His Ministers, 1509–40',
              'Early Elizabethan England, 1558–88',
            ]),
            questions: [4, 12, 16],
          },
        ],
        { title: 'Period study and British depth study' }
      ),
      paper(
        'Paper 3',
        52,
        90,
        [
          {
            marks: 52,
            choose: choose('modern-depth', 'Modern depth study', 1, [
              'Russia and the Soviet Union, 1917–41',
              'Weimar and Nazi Germany, 1918–39',
              "Mao's China, 1945–76",
              'The USA, 1954–75: Conflict at Home and Abroad',
            ]),
            // Section A 4, 12; Section B 4, 12 and 16 + 4 for SPaG.
            questions: [4, 12, 4, 12, 20],
          },
        ],
        { title: 'Modern depth study' }
      ),
    ],
    'Edexcel GCSE English Literature': [
      paper(
        'Paper 1',
        80,
        105,
        [
          {
            label: 'Section A · Shakespeare',
            marks: 40,
            choose: choose('shakespeare', 'Shakespeare play', 1, [
              'Macbeth',
              'The Tempest',
              'Romeo and Juliet',
              'Much Ado About Nothing',
              'Twelfth Night',
              'The Merchant of Venice',
            ]),
            // An extract question, then an essay on the whole play.
            questions: [20, 20],
            given: [{ kind: 'extract', lines: [25, 35] }],
            tasks: [
              task('(a) Name the act and scene the extract comes from. Then: "Explore how Shakespeare presents [a character or relationship] in this extract. Refer closely to the extract in your answer."'),
              task('(b) "In this extract, [a theme] is shown. Explain the importance of [the theme] elsewhere in the play. In your answer, you must consider: [where it is shown]; [why it is important]." No extract: the whole play, from memory.'),
            ],
          },
          {
            label: 'Section B · Post-1914 literature',
            marks: 40,
            choose: choose('post-1914', 'Post-1914 play or novel', 1, [
              'An Inspector Calls',
              "Hobson's Choice",
              'Blood Brothers',
              "Journey's End",
              'Animal Farm',
              'Lord of the Flies',
              'Anita and Me',
              'The Woman in Black',
              'The Empress',
              'Refugee Boy',
              'Coram Boy',
              "Boys Don't Cry",
            ]),
            // 32 marks plus 8 for spelling, punctuation and grammar.
            questions: [40],
            tasks: [
              task(
                'One essay from a choice of two on the student’s text, each opening with a moment from the text and then: "Explore how [the writer] presents [a character or theme] in [the text]. You must refer to the context of the [play or novel] in your answer." 32 marks plus 8 for spelling, punctuation and grammar. The texts are in copyright: describe the moment, do not quote it.',
                2
              ),
            ],
          },
        ],
        { title: 'Shakespeare and Post-1914 Literature' }
      ),
      paper(
        'Paper 2',
        80,
        135,
        [
          {
            label: 'Section A · 19th-century novel',
            marks: 40,
            choose: choose('novel', '19th-century novel', 1, [
              'Jane Eyre',
              'Great Expectations',
              'Dr Jekyll and Mr Hyde',
              'A Christmas Carol',
              'Pride and Prejudice',
              'Silas Marner',
              'Frankenstein',
            ]),
            questions: [20, 20],
            given: [{ kind: 'extract', words: [330, 450] }],
            tasks: [
              task('(a) Name the chapter the extract comes from. Then: "Explore how [the novelist] presents [a character or setting] in this extract. Refer closely to the extract in your answer."'),
              task('(b) "In this extract, [a theme] is shown. Explain the importance of [the theme] elsewhere in the novel. In your answer, you must consider: [where it is shown]; [why it is important]. You should refer to the context of the novel in your answer."'),
            ],
          },
          {
            label: 'Section B · Poetry anthology',
            marks: 20,
            choose: choose('anthology', 'Anthology collection', 1, [
              'Relationships poetry anthology',
              'Conflict poetry anthology',
              'Time and Place poetry anthology',
              'Belonging poetry anthology',
            ]),
            questions: [20],
            given: [{ kind: 'anthology-poem' }],
            tasks: [
              task('"Re-read ‘[the named poem]’. Choose one other poem from the [collection] anthology. Compare how [a theme] is presented in the two poems. In your answer, you should consider the: poets’ use of language, form and structure; influence of the contexts in which the poems were written."'),
            ],
          },
          {
            label: 'Section C · Unseen poetry',
            marks: 20,
            topics: ['Unseen poetry'],
            questions: [20],
            given: [
              {
                kind: 'unseen',
                brief:
                  'Two unseen contemporary poems on one shared theme, written for this paper by two different invented poets, 12-28 lines each. Title each and give its poet.',
              },
            ],
            tasks: [
              task('"Compare the ways the writers present [the theme] in ‘[the first poem]’ and ‘[the second poem]’. In your answer, you should compare: the ideas in the poems; the poets’ use of language, form and structure. Use evidence from both poems to support your comparison."'),
            ],
          },
        ],
        { title: '19th-century Novel and Poetry since 1789' }
      ),
    ],
    [bioA]: [
      paper('Paper 1', 100, 120, T(bioA, ...span(1, 6)), { title: 'The Natural Environment and Species Survival' }),
      paper('Paper 2', 100, 120, T(bioA, 1, 2, 3, 4, 7, 8), { title: 'Energy, Exercise and Co-ordination' }),
      paper('Paper 3', 100, 120, ALL(bioA), { title: 'General and Practical Applications in Biology', note: PRE_RELEASE }),
    ],
    [bioB]: [
      paper('Paper 1', 100, 105, T(bioB, ...span(1, 7)), { title: 'Advanced Biochemistry, Microbiology and Genetics' }),
      paper('Paper 2', 100, 105, T(bioB, 1, 2, 3, 4, 8, 9, 10), { title: 'Advanced Physiology, Evolution and Ecology' }),
      paper('Paper 3', 120, 150, ALL(bioB), { title: 'General and Practical Principles in Biology', note: PRE_RELEASE }),
    ],
    [alChem]: [
      paper('Paper 1', 90, 105, T(alChem, 1, 2, 3, 4, 5, 8, ...span(10, 15)), {
        title: 'Advanced Inorganic and Physical Chemistry',
      }),
      paper('Paper 2', 90, 105, T(alChem, 2, 3, 5, 6, 7, 9, ...span(16, 19)), {
        title: 'Advanced Organic and Physical Chemistry',
      }),
      paper('Paper 3', 120, 150, ALL(alChem), { title: 'General and Practical Principles in Chemistry' }),
    ],
    [alPhys]: [
      paper('Paper 1', 90, 105, T(alPhys, 1, 2, 3, 6, 7, 8), { title: 'Advanced Physics I' }),
      paper('Paper 2', 90, 105, T(alPhys, 1, 4, 5, ...span(9, 13)), { title: 'Advanced Physics II' }),
      paper('Paper 3', 120, 150, ALL(alPhys), { title: 'General and Practical Principles in Physics' }),
    ],
    'Edexcel A-Level Geography': [
      paper(
        'Paper 1',
        105,
        135,
        [
          {
            marks: 105,
            topics: [
              'Tectonic processes and hazards',
              'The water cycle and water insecurity',
              'The carbon cycle and energy security',
              'Geographical skills',
            ],
            choose: choose('landscape', 'Landscape system', 1, [
              'Glaciated landscapes and change',
              'Coastal landscapes and change',
            ]),
          },
        ],
        { title: 'Dynamic landscapes and physical systems' }
      ),
      paper(
        'Paper 2',
        105,
        135,
        [
          {
            marks: 105,
            topics: ['Globalisation', 'Superpowers', 'Geographical skills'],
            choose: [
              choose('places', 'Shaping places option', 1, ['Regenerating places', 'Diverse places']),
              choose('global-development', 'Global development option', 1, [
                'Health, human rights and intervention',
                'Migration, identity and sovereignty',
              ]),
            ],
          },
        ],
        { title: 'Dynamic places and human systems' }
      ),
      paper(
        'Paper 3',
        70,
        135,
        [
          'Tectonic processes and hazards',
          'Globalisation',
          'Superpowers',
          'The water cycle and water insecurity',
          'The carbon cycle and energy security',
          'Geographical skills',
        ],
        { title: 'Synoptic investigation', note: PRE_RELEASE }
      ),
    ],
    [econA]: [
      paper('Paper 1', 100, 120, T(econA, 1, 3), { title: 'Markets and business behaviour' }),
      paper('Paper 2', 100, 120, T(econA, 2, 4), { title: 'The national and global economy' }),
      paper('Paper 3', 100, 120, ALL(econA), { title: 'Microeconomics and macroeconomics' }),
    ],
    [econB]: [
      paper('Paper 1', 100, 120, T(econB, 1, 4), { title: 'Markets and how they work' }),
      paper('Paper 2', 100, 120, T(econB, 2, 3), { title: 'Competing in the global economy' }),
      paper('Paper 3', 100, 120, ALL(econB), { title: 'The economic environment and business', note: PRE_RELEASE }),
    ],
    'Edexcel A-Level Psychology': [
      paper(
        'Paper 1',
        90,
        120,
        ['Social psychology', 'Cognitive psychology', 'Biological psychology', 'Learning theories', 'Issues and debates'],
        { title: 'Foundations in psychology' }
      ),
      paper(
        'Paper 2',
        90,
        120,
        [
          {
            marks: 90,
            topics: ['Clinical psychology'],
            choose: choose('application', 'Application option', 1, [
              'Criminological psychology',
              'Child psychology',
              'Health psychology',
            ]),
          },
        ],
        { title: 'Applications of psychology' }
      ),
      paper('Paper 3', 80, 120, ['Research methods', 'Issues and debates'], { title: 'Psychological skills' }),
    ],
    [business]: [
      paper('Paper 1', 100, 120, T(business, 1, 4), { title: 'Marketing, people and global businesses' }),
      paper('Paper 2', 100, 120, T(business, 2, 3), { title: 'Business activities, decisions and strategy' }),
      paper('Paper 3', 100, 120, ALL(business), {
        title: 'Investigating business in a competitive environment',
        note: PRE_RELEASE,
      }),
    ],
    'Edexcel A-Level English Literature': [
      paper(
        'Component 1',
        60,
        135,
        [
          {
            label: 'Section A · Shakespeare',
            marks: 35,
            choose: choose('shakespeare', 'Shakespeare play', 1, ['Othello', 'Hamlet']),
            questions: [35],
            tasks: [
              task('One essay from a choice of two, open book: "Explore the ways in which Shakespeare presents [a character, relationship or theme] in [the play]. In your answer, you must consider relevant contextual factors and ideas from your critical reading." No extract.', 2),
            ],
          },
          {
            label: 'Section B · Other drama',
            marks: 25,
            choose: choose('drama', 'Other drama', 1, ['A Streetcar Named Desire']),
            questions: [25],
            tasks: [
              task('One essay from a choice of two, open book: "Explore the ways in which [the playwright] presents [a theme] in [the play]. In your answer, you must consider relevant contextual factors." No extract.', 2),
            ],
          },
        ],
        { title: 'Drama' }
      ),
      paper(
        'Component 2',
        40,
        75,
        [
          {
            marks: 40,
            choose: choose('prose', 'Two prose texts', 2, [
              'The Great Gatsby',
              'Beloved',
              'Frankenstein',
              "The Handmaid's Tale",
            ]),
            // One comparative essay on both texts.
            questions: [40],
            tasks: [
              task('One comparative essay from a choice of two on the student’s two prose texts, open book: "Compare the ways in which the writers of your two chosen texts present [an aspect of the theme]. You must relate your discussion to relevant contextual factors."', 2),
            ],
          },
        ],
        { title: 'Prose' }
      ),
      paper(
        'Component 3',
        60,
        135,
        [
          {
            label: 'Section A · Post-2000 poetry',
            marks: 30,
            topics: ['Poems of the Decade'],
            questions: [30],
            given: [
              {
                kind: 'unseen',
                brief:
                  'One unseen modern poem, as if written after 2000, written for this paper by an invented poet, 16-32 lines, on a theme it shares with Poems of the Decade (memory, identity, loss, place, family). Title it and give its poet and an invented date.',
              },
              { kind: 'anthology-poem', count: 2 },
            ],
            tasks: [
              task('One question from a choice of two, each naming a different Poems of the Decade poem: "Compare the ways in which [a theme] is presented in ‘[the unseen poem]’ and ‘[the named poem]’ from Poems of the Decade." The anthology is open book: name the poem, do not print or quote it.', 2),
            ],
          },
          {
            label: 'Section B · Specified poetry',
            marks: 30,
            topics: ['Selected poetry'],
            questions: [30],
            tasks: [
              task('One essay from a choice of two on the student’s studied poet or literary period (the student may have studied any of the specification’s options, so name none): "Explore the ways in which [a theme] is presented in at least two poems you have studied. You must relate your discussion to relevant contextual factors." Open book.', 2),
            ],
          },
        ],
        { title: 'Poetry' }
      ),
    ],
    // Each section is one 20-mark answer. Paper 2's options pair with the Paper 1 route, and
    // Paper 3's depend on both, which the student's own choices respect.
    'Edexcel A-Level History': [
      paper(
        'Paper 1',
        60,
        135,
        [
          {
            marks: 60,
            choose: choose('breadth', 'Breadth study route', 1, OPTIONS('Edexcel A-Level History', '1')),
            questions: [20, 20, 20],
          },
        ],
        { title: 'Breadth study with interpretations' }
      ),
      paper(
        'Paper 2',
        40,
        90,
        [
          {
            marks: 40,
            choose: choose('depth', 'Depth study', 1, OPTIONS('Edexcel A-Level History', '2')),
            questions: [20, 20],
          },
        ],
        { title: 'Depth study' }
      ),
      paper(
        'Paper 3',
        60,
        135,
        [
          {
            marks: 60,
            choose: choose('themes', 'Themes in breadth option', 1, OPTIONS('Edexcel A-Level History', '3')),
            questions: [20, 20, 20],
          },
        ],
        { title: 'Themes in breadth with aspects in depth' }
      ),
    ],
  };
}

function ocrPapers(): Record<string, RealPaper[]> {
  /** A tiered OCR science paper: Foundation and Higher papers are numbered apart. */
  const tiered = (n: number, higher: number, marks: number, minutes: number, topics: string[], title?: string) =>
    paper('Paper ' + n, marks, minutes, topics, { higherName: 'Paper ' + higher, title });
  const gatewayBio = 'OCR GCSE Biology A (Gateway Science)';
  const gatewayChem = 'OCR GCSE Chemistry A (Gateway Science)';
  const gatewayPhys = 'OCR GCSE Physics A (Gateway Science)';
  const combinedPhys = 'OCR GCSE Combined Science A: Gateway Science (Physics)';
  const twentyFirst = (spec: string, science: string): RealPaper[] => [
    tiered(1, 3, 90, 105, ALL(spec), 'Breadth in ' + science),
    tiered(2, 4, 90, 105, ALL(spec), 'Depth in ' + science),
  ];
  // Twenty First Century Combined Science: one paper per science, then a paper across all three.
  const combinedB = (spec: string, n: number, science: string): RealPaper[] => [
    tiered(n, n + 4, 95, 105, ALL(spec), science),
    paper('Paper 4', 95, 105, ALL(spec), {
      higherName: 'Paper 8',
      title: 'Combined science',
      note: 'The real paper mixes biology, chemistry and physics. This mock sets only this science.',
    }),
  ];
  const bioA = 'OCR A-Level Biology A';
  const chemA = 'OCR A-Level Chemistry A';
  const chemB = 'OCR A-Level Chemistry B (Salters)';
  const physA = 'OCR A-Level Physics A';
  const physB = 'OCR A-Level Physics B (Advancing Physics)';
  const economics = 'OCR A-Level Economics';
  const computing = 'OCR A-Level Computer Science';
  const gcseComputing = 'OCR GCSE Computer Science';
  const biologyB = 'OCR A-Level Biology B (Advancing Biology)';
  const historyA = 'OCR GCSE History A (Explaining the Modern World)';
  const historyB = 'OCR GCSE History B (Schools History Project)';
  const alHistory = 'OCR A-Level History';
  return {
    [gatewayBio]: [
      tiered(1, 3, 90, 105, T(gatewayBio, 1, 2, 3, 7)),
      tiered(2, 4, 90, 105, T(gatewayBio, 4, 5, 6, 7)),
    ],
    [gatewayChem]: [
      tiered(1, 3, 90, 105, T(gatewayChem, 1, 2, 3, 7)),
      tiered(2, 4, 90, 105, T(gatewayChem, 4, 5, 6, 7)),
    ],
    [gatewayPhys]: [
      tiered(1, 3, 90, 105, T(gatewayPhys, 1, 2, 3, 4, 9)),
      tiered(2, 4, 90, 105, T(gatewayPhys, 5, 6, 7, 8, 9)),
    ],
    'OCR GCSE Biology B (Twenty First Century Science)': twentyFirst('OCR GCSE Biology B (Twenty First Century Science)', 'biology'),
    'OCR GCSE Chemistry B (Twenty First Century Science)': twentyFirst(
      'OCR GCSE Chemistry B (Twenty First Century Science)',
      'chemistry'
    ),
    'OCR GCSE Physics B (Twenty First Century Science)': twentyFirst('OCR GCSE Physics B (Twenty First Century Science)', 'physics'),
    'OCR GCSE Combined Science A: Gateway Science (Biology)': [
      tiered(1, 7, 60, 70, T(gatewayBio, 1, 2, 3, 7)),
      tiered(2, 8, 60, 70, T(gatewayBio, 4, 5, 6, 7)),
    ],
    'OCR GCSE Combined Science A: Gateway Science (Chemistry)': [
      tiered(3, 9, 60, 70, T(gatewayChem, 1, 2, 3, 7)),
      tiered(4, 10, 60, 70, T(gatewayChem, 4, 5, 6, 7)),
    ],
    [combinedPhys]: [
      tiered(5, 11, 60, 70, T(combinedPhys, 1, 2, 3, 7)),
      tiered(6, 12, 60, 70, T(combinedPhys, 4, 5, 6, 7)),
    ],
    'OCR GCSE Combined Science B: Twenty First Century Science (Biology)': combinedB(
      'OCR GCSE Combined Science B: Twenty First Century Science (Biology)',
      1,
      'Biology'
    ),
    'OCR GCSE Combined Science B: Twenty First Century Science (Chemistry)': combinedB(
      'OCR GCSE Combined Science B: Twenty First Century Science (Chemistry)',
      2,
      'Chemistry'
    ),
    'OCR GCSE Combined Science B: Twenty First Century Science (Physics)': combinedB(
      'OCR GCSE Combined Science B: Twenty First Century Science (Physics)',
      3,
      'Physics'
    ),
    'OCR GCSE Geography A': [
      paper('Paper 1', 60, 60, ['Landscapes of the UK', 'People of the UK', 'UK environmental challenges'], {
        title: 'Living in the UK today',
      }),
      paper('Paper 2', 60, 60, ['Ecosystems of the planet', 'People of the planet', 'Environmental threats to our planet'], {
        title: 'The world around us',
      }),
      paper('Paper 3', 80, 90, ['Geographical skills', 'Fieldwork'], { title: 'Geographical skills' }),
    ],
    'OCR GCSE Geography B': [
      paper(
        'Paper 1',
        70,
        75,
        ['Global hazards', 'Changing climate', 'Distinctive landscapes', 'Sustaining ecosystems', 'Fieldwork', 'Geographical skills'],
        { title: 'Our natural world' }
      ),
      paper(
        'Paper 2',
        70,
        75,
        ['Urban futures', 'Dynamic development', 'UK in the 21st century', 'Resource reliance', 'Fieldwork', 'Geographical skills'],
        { title: 'People and society' }
      ),
      paper(
        'Paper 3',
        60,
        90,
        [
          'Global hazards',
          'Changing climate',
          'Distinctive landscapes',
          'Sustaining ecosystems',
          'Urban futures',
          'Dynamic development',
          'UK in the 21st century',
          'Resource reliance',
          'Geographical skills',
        ],
        { title: 'Geographical exploration', note: PRE_RELEASE }
      ),
    ],
    'OCR GCSE Psychology': [
      paper('Paper 1', 90, 90, ['Criminal psychology', 'Development', 'Psychological problems', 'Research methods'], {
        title: 'Studies and applications in psychology 1',
      }),
      paper('Paper 2', 90, 90, ['Social influence', 'Memory', 'Sleep and dreaming', 'Research methods'], {
        title: 'Studies and applications in psychology 2',
      }),
    ],
    'OCR GCSE Business': [
      paper('Paper 1', 80, 90, ['Business activity', 'Marketing', 'People', 'The interdependent nature of business'], {
        title: 'Business activity, marketing and people',
      }),
      paper('Paper 2', 80, 90, ['Operations', 'Finance', 'Influences on business', 'The interdependent nature of business'], {
        title: 'Operations, finance and influences on business',
      }),
    ],
    [gcseComputing]: [
      paper('Paper 1', 80, 90, T(gcseComputing, ...span(1, 6)), { title: 'Computer systems' }),
      paper('Paper 2', 80, 90, T(gcseComputing, ...span(7, 11)), {
        title: 'Computational thinking, algorithms and programming',
      }),
    ],
    'OCR GCSE English Literature': [
      paper(
        'Component 1',
        80,
        120,
        [
          {
            label: 'Section A · Modern prose or drama',
            marks: 40,
            choose: choose('modern', 'Modern prose or drama text', 1, [
              'Anita and Me',
              'Never Let Me Go',
              'Animal Farm',
              'An Inspector Calls',
              'DNA',
              'Leave Taking',
            ]),
            // One question in two parts. The specification gives the parts no marks; 20 each
            // is the split on OCR's past papers, not confirmed from the specification.
            questions: [20, 20],
            given: [
              { kind: 'extract' },
              {
                kind: 'unseen',
                brief:
                  'One unseen modern extract of 400-550 words in the same genre as the student’s set text (a play script for a play, prose for a novel), written for this paper, linked by theme to a moment in the set text. Introduce it in one line with an invented title, author and date.',
              },
            ],
            tasks: [
              task('(a) "Compare how [a theme or relationship] is presented in [the moment of the set text] and in [the unseen extract]."'),
              task('(b) "Explore another moment in [the set text] which presents [the same theme]. Refer to language, form and structure, and to context." From memory: closed text.'),
            ],
          },
          {
            label: 'Section B · 19th-century prose',
            marks: 40,
            choose: choose('novel', '19th-century novel', 1, [
              'Great Expectations',
              'Pride and Prejudice',
              'The War of the Worlds',
              'Dr Jekyll and Mr Hyde',
              'Jane Eyre',
              'A Christmas Carol',
            ]),
            questions: [40],
            given: [{ kind: 'extract', words: [330, 480] }],
            tasks: [
              task('One question from a choice of two, as OCR sets it: "Either: [the extract-based question] Explore how [the novelist] presents [a character or theme] in this extract. Refer closely to language and features of form and structure. You should make links to the whole novel. Or: [the discursive question, no extract] Explore [a theme] in [the novel]. Refer to the whole novel and to context." Name the chapter the extract comes from.', 2),
            ],
          },
        ],
        { title: 'Exploring modern and literary heritage texts' }
      ),
      paper(
        'Component 2',
        80,
        120,
        [
          {
            label: 'Section A · Poetry across time',
            marks: 40,
            topics: ['Unseen poetry'],
            choose: choose('cluster', 'Poetry cluster', 1, [
              'Love and Relationships poetry',
              'Conflict poetry anthology',
              'Youth and Age poetry anthology',
            ]),
            // Comparing an anthology poem with an unseen one, then another anthology poem.
            questions: [20, 20],
            given: [
              { kind: 'anthology-poem' },
              {
                kind: 'unseen',
                brief:
                  'One unseen poem, written for this paper by an invented poet, 12-28 lines, linked by theme to the named anthology poem. Title it and give its poet and an invented date.',
              },
            ],
            tasks: [
              task('(a) "Compare how [a theme] is presented in ‘[the named anthology poem]’ and ‘[the unseen poem]’. In your answer you should compare: the ideas in the poems; the poets’ use of language, form and structure; any relevant contexts."'),
              task('(b) "Explore in detail one other poem from your anthology cluster which also presents [the theme]. Refer to the poet’s use of language, form and structure." Closed text: from memory.'),
            ],
          },
          {
            label: 'Section B · Shakespeare',
            marks: 40,
            choose: choose('shakespeare', 'Shakespeare play', 1, [
              'Romeo and Juliet',
              'The Merchant of Venice',
              'Macbeth',
              'Much Ado About Nothing',
            ]),
            questions: [40],
            given: [{ kind: 'extract', lines: [25, 40] }],
            tasks: [
              task('One question from a choice of two, as OCR sets it: "Either: [the extract-based question] Explore how Shakespeare presents [a character or theme] in this extract. Refer closely to language and features of form and structure. You should make links to the whole play. Or: [the discursive question, no extract] Explore [a theme] in [the play]. Refer to the whole play and to context." Name the act and scene the extract comes from.', 2),
            ],
          },
        ],
        { title: 'Exploring poetry and Shakespeare' }
      ),
    ],
    [bioA]: [
      paper('Paper 1', 100, 135, T(bioA, 1, 2, 3, 5), { title: 'Biological processes' }),
      paper('Paper 2', 100, 135, T(bioA, 1, 2, 4, 6), { title: 'Biological diversity' }),
      paper('Paper 3', 70, 90, ALL(bioA), { title: 'Unified biology' }),
    ],
    [chemA]: [
      paper('Paper 1', 100, 135, T(chemA, 1, 2, 3, 5), { title: 'Periodic table, elements and physical chemistry' }),
      paper('Paper 2', 100, 135, T(chemA, 1, 2, 4, 6), { title: 'Synthesis and analytical techniques' }),
      paper('Paper 3', 70, 90, ALL(chemA), { title: 'Unified chemistry' }),
    ],
    [chemB]: [
      paper('Paper 1', 110, 135, ALL(chemB), { title: 'Fundamentals of chemistry' }),
      paper('Paper 2', 100, 135, ALL(chemB), { title: 'Scientific literacy in chemistry', note: PRE_RELEASE }),
      paper('Paper 3', 60, 90, ALL(chemB), { title: 'Practical skills in chemistry' }),
    ],
    [physA]: [
      paper('Paper 1', 100, 135, T(physA, 1, 2, 3, 5), { title: 'Modelling physics' }),
      paper('Paper 2', 100, 135, T(physA, 1, 2, 4, 6), { title: 'Exploring physics' }),
      paper('Paper 3', 70, 90, ALL(physA), { title: 'Unified physics' }),
    ],
    [physB]: [
      paper('Paper 1', 110, 135, ALL(physB), { title: 'Fundamentals of physics' }),
      paper('Paper 2', 100, 135, ALL(physB), { title: 'Scientific literacy in physics', note: PRE_RELEASE }),
      paper('Paper 3', 60, 90, ALL(physB), { title: 'Practical skills in physics' }),
    ],
    'OCR A-Level Geography': [
      paper(
        'Paper 1',
        66,
        90,
        [
          {
            marks: 66,
            topics: ["Earth's life support systems", 'Geographical skills'],
            choose: choose('landscape', 'Landscape system', 1, ['Coastal landscapes', 'Glaciated landscapes', 'Dryland landscapes']),
          },
        ],
        { title: 'Physical systems' }
      ),
      paper(
        'Paper 2',
        66,
        90,
        [
          {
            marks: 66,
            topics: ['Changing spaces; making places', 'Geographical skills'],
            choose: [
              choose('global-system', 'Global system', 1, ['Trade in the contemporary world', 'Global migration']),
              choose('global-governance', 'Global governance', 1, ['Human rights', 'Power and borders']),
            ],
          },
        ],
        { title: 'Human interactions' }
      ),
      paper(
        'Paper 3',
        108,
        150,
        [
          {
            marks: 108,
            choose: choose('debates', 'Two geographical debates', 2, [
              'Climate change',
              'Disease dilemmas',
              'Exploring oceans',
              'Future of food',
              'Hazardous Earth',
            ]),
          },
        ],
        { title: 'Geographical debates' }
      ),
    ],
    [economics]: [
      paper('Paper 1', 80, 120, T(economics, ...span(1, 4)), { title: 'Microeconomics' }),
      paper('Paper 2', 80, 120, T(economics, ...span(5, 9)), { title: 'Macroeconomics' }),
      paper('Paper 3', 80, 120, ALL(economics), { title: 'Themes in economics' }),
    ],
    'OCR A-Level Psychology': [
      paper('Paper 1', 90, 120, ['Research methods'], { title: 'Research methods' }),
      paper(
        'Paper 2',
        105,
        120,
        [
          'Social area core studies',
          'Cognitive area core studies',
          'Developmental area core studies',
          'Biological area core studies',
          'Individual differences area core studies',
        ],
        { title: 'Psychological themes through core studies' }
      ),
      paper(
        'Paper 3',
        105,
        120,
        [
          {
            marks: 105,
            topics: ['Issues in mental health'],
            choose: choose('applied', 'Two applied options', 2, [
              'Child psychology',
              'Criminal psychology',
              'Environmental psychology',
              'Sport and exercise psychology',
            ]),
          },
        ],
        { title: 'Applied psychology' }
      ),
    ],
    'OCR A-Level Business': [
      paper('Paper 1', 80, 120, ALL('OCR A-Level Business'), { title: 'Operating in a local business environment', note: PRE_RELEASE }),
      paper('Paper 2', 80, 120, ALL('OCR A-Level Business'), { title: 'The UK business environment' }),
      paper('Paper 3', 80, 120, ALL('OCR A-Level Business'), { title: 'The global business environment' }),
    ],
    [computing]: [
      paper('Paper 1', 140, 150, T(computing, ...span(1, 5)), { title: 'Computer systems' }),
      paper('Paper 2', 140, 150, T(computing, ...span(6, 8)), { title: 'Algorithms and programming' }),
    ],
    [biologyB]: [
      paper('Paper 1', 110, 135, ALL(biologyB), { title: 'Fundamentals of biology' }),
      paper('Paper 2', 100, 135, ALL(biologyB), { title: 'Scientific literacy in biology', note: PRE_RELEASE }),
      paper('Paper 3', 60, 90, ALL(biologyB), { title: 'Practical skills in biology' }),
    ],
    // J410 v1.9: question marks as the specification's assessment tables give them.
    [historyA]: [
      paper(
        'Paper 1',
        105,
        105,
        [
          {
            label: 'Section A · Period study',
            marks: 65,
            topics: [OPTIONS(historyA, 'International Relations')[0]],
            // Outline, explain, compare interpretations; the essay carries 5 for SPaG.
            questions: [5, 10, 25, 25],
          },
          {
            label: 'Section B · Non-British depth study',
            marks: 40,
            choose: choose('non-british-depth', 'Non-British depth study', 1, OPTIONS(historyA, 'China', 'Germany', 'South Africa', 'The USA')),
            questions: [2, 10, 5, 5, 18],
          },
        ],
        { title: 'Period study with non-British depth study' }
      ),
      paper(
        'Paper 2',
        50,
        60,
        [
          {
            marks: 50,
            choose: choose('thematic', 'Thematic study', 1, OPTIONS(historyA, 'Migration', 'Power', 'War')),
            questions: [4, 8, 14, 24],
          },
        ],
        { title: 'Thematic study' }
      ),
      paper(
        'Paper 3',
        55,
        75,
        [
          {
            label: 'Section A · British depth study',
            marks: 35,
            choose: choose('british-depth', 'British depth study', 1, OPTIONS(historyA, 'The Impact', 'The English', 'Personal Rule')),
            // The essay carries 5 for SPaG.
            questions: [10, 25],
          },
          {
            label: 'Section B · The historic environment',
            marks: 20,
            choose: choose('historic-environment', 'Historic environment', 1, OPTIONS(historyA, 'Urban', 'Castles')),
            questions: [10, 10],
          },
        ],
        { title: 'British depth study with a study of the historic environment' }
      ),
    ],
    // J411 v2.0: each section is 40 marks; its question split is not confirmed, so marks spread.
    [historyB]: [
      paper(
        'Paper 1',
        80,
        105,
        [
          {
            label: 'Section A · Thematic study',
            marks: 40,
            choose: choose('thematic', 'Thematic study', 1, OPTIONS(historyB, "The People's", 'Crime', 'Migrants')),
          },
          {
            label: 'Section B · British depth study',
            marks: 40,
            choose: choose('british-depth', 'British depth study', 1, OPTIONS(historyB, 'The Norman', 'The Elizabethans', 'Britain in')),
          },
        ],
        { title: 'British history: thematic study and depth study' }
      ),
      paper('Paper 2', 50, 60, ['History Around Us'], {
        title: 'History Around Us',
        note:
          'The real paper is set on the historic site the centre studied. Instead, describe a real ' +
          'historic site within each question, with any evidence the question needs.',
      }),
      paper(
        'Paper 3',
        80,
        105,
        [
          {
            label: 'Section A · Period study',
            marks: 40,
            choose: choose('period', 'Period study', 1, OPTIONS(historyB, 'Viking', 'The Mughal', 'The Making')),
          },
          {
            label: 'Section B · World depth study',
            marks: 40,
            choose: choose('world-depth', 'World depth study', 1, OPTIONS(historyB, 'The First Crusade', 'Aztecs', 'Living under')),
          },
        ],
        { title: 'World history: period study and depth study' }
      ),
    ],
    // H505 v3.2.
    [alHistory]: [
      paper(
        'Unit Y1',
        50,
        90,
        [{ marks: 50, choose: choose('british-period', 'British period study', 1, OPTIONS(alHistory, 'Y1')), questions: [30, 20] }],
        { title: 'British period study and enquiry' }
      ),
      paper(
        'Unit Y2',
        30,
        60,
        [{ marks: 30, choose: choose('non-british-period', 'Non-British period study', 1, OPTIONS(alHistory, 'Y2')), questions: [10, 20] }],
        { title: 'Non-British period study' }
      ),
      paper(
        'Unit Y3',
        80,
        150,
        [
          {
            marks: 80,
            choose: choose('thematic', 'Thematic study', 1, OPTIONS(alHistory, 'Y3')),
            // Interpretations, then two themes essays from a choice of three.
            questions: [30, 25, 25],
          },
        ],
        { title: 'Thematic study and historical interpretations' }
      ),
    ],
    // H472 v2.2. Component 2 is sat on a topic area: an unseen extract, then an essay on two of its texts.
    'OCR A-Level English Literature': [
      paper(
        'Component 1',
        60,
        150,
        [
          {
            label: 'Section 1 · Shakespeare',
            marks: 30,
            choose: choose('shakespeare', 'Shakespeare play', 1, [
              'Hamlet',
              'King Lear',
              'Othello',
              'Richard III',
              'The Taming of the Shrew',
              'The Tempest',
            ]),
            // Close analysis of an extract, then a proposition about the whole play.
            questions: [15, 15],
            given: [{ kind: 'extract', lines: [30, 45] }],
            tasks: [
              task('(a) Name the act and scene the extract comes from. Then: "Discuss Shakespeare’s presentation of [a character or relationship] in this extract."'),
              task('(b) "‘[A proposition about the whole play]’ How far do you agree with this view? In your answer you should either explore other parts of the play or develop a comparison with another part of the play." No extract: closed text.'),
            ],
          },
          {
            label: 'Section 2 · Drama and poetry pre-1900',
            marks: 30,
            choose: [
              choose('drama', 'Pre-1900 drama', 1, [
                'Edward II',
                'The Duchess of Malfi',
                'She Stoops to Conquer',
                "A Doll's House",
                'An Ideal Husband',
              ]),
              choose('poetry', 'Pre-1900 poetry', 1, [
                "Chaucer: The Merchant's Prologue and Tale",
                'Milton: Paradise Lost Books 9 and 10',
                'Coleridge: Selected Poems',
                'Tennyson: Maud',
                'Christina Rossetti poetry',
              ]),
            ],
            questions: [30],
            tasks: [
              task('One question from a choice of six, each a proposition on a theme (e.g. family, power, desire, betrayal): "‘[The proposition]’ In the light of this view, discuss how [the theme] is presented in one drama and one poetry text you have studied." Name no texts: write each to fit any pair the student studied.', 6),
            ],
          },
        ],
        { title: 'Drama and poetry pre-1900' }
      ),
      paper(
        'Component 2',
        60,
        150,
        [
          {
            marks: 60,
            choose: choose('topic-area', 'Topic area', 1, [
              'American Literature 1880–1940',
              'The Gothic',
              'Dystopia',
              'Women in Literature',
              'The Immigrant Experience',
            ]),
            questions: [30, 30],
            given: [
              {
                kind: 'unseen',
                brief:
                  'One unseen prose extract of 500-700 words, written for this paper, from an invented text in the student’s topic area (written in its period and style: an American story of 1880-1940, a Gothic tale, a dystopian novel, writing about women’s lives, or about immigration). Introduce it in one line with an invented author and date.',
              },
            ],
            tasks: [
              task('Section 1: "Discuss ways in which [the writer] presents [an aspect of the topic area] in this extract. In your answer, explore the author’s use of narrative perspective and literary techniques."'),
              task('Section 2, one from a choice of three: "‘[A proposition about the topic area]’ In the light of this view, compare ways in which writers explore [the aspect] in two texts you have studied." One text must be one of the topic area’s core texts.', 3),
            ],
          },
        ],
        { title: 'Comparative and contextual study' }
      ),
    ],
  };
}

const ENGLISH_LANGUAGE = 'English Language is offered with AQA only.';

/** UK courses without a full mock, and why. Every UK course is here or in REAL_PAPERS. */
const PENDING: Record<string, string> = {
  'Edexcel GCSE English Language': ENGLISH_LANGUAGE,
  'OCR GCSE English Language': ENGLISH_LANGUAGE,
  'Edexcel A-Level English Language': ENGLISH_LANGUAGE,
  'Edexcel A-Level English Language and Literature': ENGLISH_LANGUAGE,
  'OCR A-Level English Language': ENGLISH_LANGUAGE,
};

export type FullMockStatus = { available: true; papers: RealPaper[] } | { available: false; reason: string };

/** Whether a course can have a full mock, from its saved specification. */
export function fullMockStatus(course: UserSubject | null): FullMockStatus | null {
  const name = getSavedSpecName(course);
  if (!name) return null;
  const papers = (course?.spec_tier === 'Foundation' && FOUNDATION_PAPERS[name]) || REAL_PAPERS[name];
  if (papers) return { available: true, papers };
  if (PENDING[name]) return { available: false, reason: PENDING[name] };
  return null;
}

/** The paper's name for the course's tier (OCR GCSE Maths Higher sits Papers 4-6). */
export const realPaperName = (real: RealPaper, course: UserSubject | null) =>
  (course?.spec_tier === 'Higher' && real.higherName) || real.name;
