import { getSavedSpecName, specifications, type UserSubject } from '@/lib/ai/subjectConfig';
import { ALL_BOARD_TOPICS } from '@/lib/curriculum/boardTopics';
import { ADDED_TOPICS } from '@/lib/curriculum/addedTopics';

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
export type RealBlock = {
  label?: string;
  marks: number;
  topics?: string[];
  /** One option set, or several sat in the same section (OCR A-Level Geography's global systems and governance). */
  choose?: RealChoice | RealChoice[];
  questions?: number[];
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

const AQA_ENGLISH_LANGUAGE = [
  paper('Paper 1', 80, 105, ['Paper 1 · Fiction and creative writing'], {
    title: 'Explorations in creative reading and writing',
  }),
  paper('Paper 2', 80, 105, ['Paper 2 · Viewpoints and perspectives'], {
    title: "Writers' viewpoints and perspectives",
  }),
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
      },
      { label: 'Section C · Unseen poetry', marks: 32, topics: ['Unseen poetry'], questions: [24, 8] },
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
        },
        {
          label: "Section B · Children's language development",
          marks: 30,
          topics: ['Child language development'],
          questions: [30],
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
        },
        { label: 'Section B · Language discourses', marks: 70, topics: ['Language discourses'], questions: [40, 30] },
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
        },
        { label: 'Section B · Unseen poetry', marks: 25, topics: ['Unseen poetry'], questions: [25] },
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
        },
        { label: 'Section B · Unseen prose', marks: 25, topics: ['Unseen prose'], questions: [25] },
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
        },
      ],
      { title: 'Literary genres' }
    ),
    paper(
      'Paper 2',
      75,
      150,
      [
        { label: 'Section A · Unseen passage', marks: 25, topics: ['Unseen passage'], questions: [25] },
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
};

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
            choose: choose('shakespeare', 'Shakespeare play', 1, ['Macbeth', 'Romeo and Juliet', 'The Merchant of Venice']),
            // An extract question, then an essay on the whole play.
            questions: [20, 20],
          },
          {
            label: 'Section B · Post-1914 literature',
            marks: 40,
            choose: choose('post-1914', 'Post-1914 play or novel', 1, [
              'An Inspector Calls',
              'Blood Brothers',
              "Journey's End",
              'Animal Farm',
            ]),
            // 32 marks plus 8 for spelling, punctuation and grammar.
            questions: [40],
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
              'A Christmas Carol',
              'Dr Jekyll and Mr Hyde',
              'Frankenstein',
              'Pride and Prejudice',
              'Great Expectations',
            ]),
            questions: [20, 20],
          },
          {
            label: 'Section B · Poetry anthology',
            marks: 20,
            choose: choose('anthology', 'Anthology collection', 1, [
              'Conflict poetry anthology',
              'Relationships poetry anthology',
            ]),
            questions: [20],
          },
          { label: 'Section C · Unseen poetry', marks: 20, topics: ['Unseen poetry'], questions: [20] },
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
          },
          {
            label: 'Section B · Other drama',
            marks: 25,
            choose: choose('drama', 'Other drama', 1, ['A Streetcar Named Desire']),
            questions: [25],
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
          },
        ],
        { title: 'Prose' }
      ),
      paper(
        'Component 3',
        60,
        135,
        [
          { label: 'Section A · Post-2000 poetry', marks: 30, topics: ['Poems of the Decade'], questions: [30] },
          { label: 'Section B · Specified poetry', marks: 30, topics: ['Selected poetry'], questions: [30] },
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
              'An Inspector Calls',
              "Journey's End",
              'Anita and Me',
              'Never Let Me Go',
            ]),
            questions: [40],
          },
          {
            label: 'Section B · 19th-century prose',
            marks: 40,
            choose: choose('novel', '19th-century novel', 1, [
              'A Christmas Carol',
              'Dr Jekyll and Mr Hyde',
              'Pride and Prejudice',
              'Great Expectations',
            ]),
            questions: [40],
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
            choose: choose('cluster', 'Poetry cluster', 1, ['Conflict poetry anthology', 'Love and Relationships poetry']),
            // Comparing an anthology poem with an unseen one, then another anthology poem.
            questions: [20, 20],
          },
          {
            label: 'Section B · Shakespeare',
            marks: 40,
            choose: choose('shakespeare', 'Shakespeare play', 1, ['Macbeth', 'Romeo and Juliet', 'The Tempest']),
            questions: [40],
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
  const papers = REAL_PAPERS[name];
  if (papers) return { available: true, papers };
  if (PENDING[name]) return { available: false, reason: PENDING[name] };
  return null;
}

/** The paper's name for the course's tier (OCR GCSE Maths Higher sits Papers 4-6). */
export const realPaperName = (real: RealPaper, course: UserSubject | null) =>
  (course?.spec_tier === 'Higher' && real.higherName) || real.name;
