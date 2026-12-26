import { DOCUMENT_CODES } from '@/lib/curriculum/specSections';

/**
 * How many of a course's marks test each assessment objective (AO), from the "assessment
 * objective weightings" tables in the boards' specifications (read 26 December 2026), and the
 * plan that holds a question set to them. Left to itself the model wrote mocks that were
 * 65-85% recall with no analysis at all.
 *
 * Left out on purpose: English and the languages, whose mocks follow the real tasks (each of
 * which fixes its own objectives), and History, whose source and interpretation objectives need
 * sources a question here does not print. Those courses, and any outside GCSE and A-Level, get
 * no plan.
 */

type Weights = number[];
/** `papers` by number (a Higher paper's own number too, as OCR numbers them on), where the board splits the objectives differently on each. Any scale: only the ratio counts. */
type Course = { family: keyof typeof OBJECTIVES; all: Weights; higher?: Weights; papers?: Record<string, Weights> };

const SCIENCE = [
  'demonstrate knowledge and understanding: recall, describe or explain the course content itself',
  'apply knowledge to a specific, unfamiliar context, case or practical set out in the question, or to a calculation',
  'analyse, interpret or evaluate information, data or a method given in the question: draw a conclusion, make a judgement or improve a procedure',
];
const OBJECTIVES = {
  science: SCIENCE,
  psychology: [SCIENCE[0], 'apply psychological knowledge to a scenario or a study described in the question', 'analyse and evaluate psychological theories, studies, methods or data, and reach a judgement'],
  maths: [
    'use and apply standard techniques: recall facts and carry out routine procedures',
    'reason, interpret and communicate mathematically: give a proof, find and explain the error in working that is shown, decide with reasons whether a claim is true, or interpret what a result means. "Show that" before a routine manipulation is AO1, not this',
    'solve non-routine problems, mathematical or in a real context: the student must work out for themselves which mathematics to use, connect different topics or form their own equation, and interpret the result. A question that names or plainly implies its one standard method is AO1, not this',
  ],
  computing: [
    'demonstrate knowledge and understanding of the principles and concepts of computer science',
    'apply that knowledge to a specific situation, program or data given in the question',
    'analyse a problem in computational terms: design, write, trace, refine or evaluate a solution, or make a reasoned judgement',
  ],
  geographyGcse: [
    'recall knowledge of locations, places, processes and environments',
    'show geographical understanding: explain concepts, and how places, environments and processes interrelate',
    'apply knowledge to interpret, analyse and evaluate geographical information and issues given in the question, and make a judgement',
    'use geographical skills: read and work with maps, graphs, tables, statistics or fieldwork data given in the question',
  ],
  geographyALevel: [
    'demonstrate knowledge and understanding of places, environments, concepts and processes',
    'apply that knowledge in a different context to interpret, analyse and evaluate geographical information and issues',
    'use quantitative, qualitative or fieldwork skills to interpret, analyse and evaluate data and evidence given in the question',
  ],
  businessGcse: [
    'demonstrate knowledge and understanding of concepts and issues',
    'apply that knowledge to a named business, market or situation described in the question',
    'analyse and evaluate information about it, make a judgement and draw a conclusion',
  ],
  businessALevel: [
    'demonstrate knowledge of terms, concepts, theories and models',
    'apply that knowledge to a specific business or economic context, case or data given in the question',
    'analyse: build developed chains of cause and effect',
    'evaluate: weigh the arguments and evidence and reach a supported judgement',
  ],
} satisfies Record<string, string[]>;

const same = (codes: string, course: Course) => codes.split(' ').map((code) => [code, course] as const);
const twentyFirstCentury = { family: 'science', all: [40, 40, 20], papers: { 1: [24, 18, 8], 2: [16, 22, 12], 3: [24, 18, 8], 4: [16, 22, 12] } } satisfies Course;
const edexcelScience = { family: 'science', all: [32, 42, 26], papers: { 1: [12, 13, 6], 2: [12, 13, 6], 3: [9, 17, 14] } } satisfies Course;
const ocrScienceA = { family: 'science', all: [32.5, 41.5, 26.5], papers: { 1: [13.5, 15.5, 8.5], 2: [13.5, 15.5, 8.5], 3: [5.5, 10.5, 9.5] } } satisfies Course;

const COURSES = new Map<string, Course>([
  // GCSE. Ofqual fixes the sciences and Maths across the boards.
  ...same('8461 8462 8463 8464 1BI0 1CH0 1PH0 1SC0 J247 J248 J249 J250', { family: 'science', all: [40, 40, 20] }),
  ...same('J257 J258 J259', twentyFirstCentury),
  ...same('J260', { family: 'science', all: [40, 40, 20], papers: { ...Object.fromEntries([1, 2, 3, 5, 6, 7].map((n) => [n, [11.94, 10.56, 3.9]])), 4: [4.18, 8.32, 8.3], 8: [4.18, 8.32, 8.3] } }),
  ...same('8300 1MA1 J560', { family: 'maths', all: [50, 25, 25], higher: [40, 30, 30] }),
  ...same('8035', { family: 'geographyGcse', all: [15, 25, 35, 25], papers: { 1: [7.5, 11, 8.5, 8], 2: [7.5, 11, 8.5, 8], 3: [0, 3, 18, 9] } }),
  ...same('1GA0', { family: 'geographyGcse', all: [15, 25, 35, 25], papers: { 1: [6.7, 11.3, 11.3, 8.3], 2: [6.7, 11.3, 11.3, 8.3], 3: [1.6, 2.4, 12.4, 8.4] } }),
  ...same('1GB0', { family: 'geographyGcse', all: [15, 25, 35, 25], papers: { 1: [7.5, 13.7, 8.7, 7.5], 2: [5, 7.5, 14.2, 10.8], 3: [2.5, 3.8, 12.1, 6.7] } }),
  ...same('J383', { family: 'geographyGcse', all: [15, 25, 35, 25], papers: { 1: [7.5, 11, 8, 3.5], 2: [7.5, 11, 8, 3.5], 3: [0, 3, 19, 18] } }),
  ...same('J384', { family: 'geographyGcse', all: [15, 25, 35, 25], papers: { 1: [7.5, 7.5, 11.5, 9], 2: [7.5, 7.5, 11.5, 9], 3: [0, 10, 12, 7] } }),
  ...same('8136 8132 1BS0 J204', { family: 'businessGcse', all: [35, 35, 30] }),
  ...same('8182 J203', { family: 'psychology', all: [35, 35, 30] }),
  ...same('1PS0', { family: 'psychology', all: [35, 35, 30], papers: { 1: [20.3, 14.6, 20.3], 2: [14.2, 20.3, 10.1] } }),
  ...same('8525', { family: 'computing', all: [30, 40, 30], papers: { 1: [4.4, 20, 25.6], 2: [25.6, 20, 4.4] } }),
  ...same('1CP2', { family: 'computing', all: [30, 40, 30], papers: { 1: [30, 20, 0], 2: [0, 20, 30] } }),
  ...same('J277', { family: 'computing', all: [30, 40, 30], papers: { 1: [21, 29, 0], 2: [9, 11, 30] } }),
  // A-Level, at the middle of each published range. Written papers only: `all` leaves out coursework.
  ...same('7402', { family: 'science', all: [32.5, 42.5, 27.5], papers: { 1: [46, 32, 22], 2: [25, 54, 21], 3: [30, 37, 33] } }),
  ...same('7405', { family: 'science', all: [30, 45, 25], papers: { 1: [30, 48, 22], 2: [30, 48, 22], 3: [32, 34, 34] } }),
  ...same('7408', { family: 'science', all: [33, 42, 25], papers: { 1: [34, 38, 28], 2: [32, 53, 15], 3: [31, 35, 32] } }),
  ...same('9BN0', { family: 'science', all: [32, 42, 26], papers: { 1: [12, 13, 8], 2: [12, 13, 8], 3: [9, 15, 9] } }),
  ...same('9BI0 9CH0 9PH0', edexcelScience),
  ...same('H420 H432 H556', ocrScienceA),
  ...same('H422', { family: 'science', all: [32.5, 42, 26.5], papers: { 1: [16, 16.5, 8], 2: [11, 16, 10.5], 3: [5.5, 9.5, 7.5] } }),
  ...same('H433', { family: 'science', all: [32.5, 42, 27.5], papers: { 1: [18, 16.5, 6.5], 2: [9.5, 16, 12.5], 3: [5, 9.5, 8.5] } }),
  ...same('H557', { family: 'science', all: [32.5, 42, 26.5], papers: { 1: [16, 16.5, 8.5], 2: [11.5, 16, 10.5], 3: [5, 9.5, 7.5] } }),
  ...same('7357 9MA0 H240 H640', { family: 'maths', all: [50, 25, 25] }),
  ...same('7037', { family: 'geographyALevel', all: [17.5, 16.5, 3.5] }),
  ...same('9GE0', { family: 'geographyALevel', all: [31.5, 37.5, 11], papers: { 1: [13, 15.75, 1.25], 2: [13, 15.75, 1.25], 3: [5.5, 6, 8.5] } }),
  ...same('H481', { family: 'geographyALevel', all: [34, 38, 8], papers: { 1: [10, 9, 3], 2: [10, 9, 3], 3: [14, 20, 2] } }),
  ...same('7136', { family: 'businessALevel', all: [21.5, 27.5, 27.5, 23.5], papers: { 1: [6.5, 8.5, 10, 8.5], 2: [6.5, 8.5, 10, 8.5], 3: [8.5, 10.5, 7.5, 6.5] } }),
  ...same('9EC0', { family: 'businessALevel', all: [23, 23, 27, 27] }),
  ...same('9EB0 9BS0', { family: 'businessALevel', all: [21, 23, 29, 27] }),
  ...same('H460 H431', { family: 'businessALevel', all: [25, 25, 25, 25] }),
  ...same('7132', { family: 'businessALevel', all: [23.5, 25.5, 26.5, 24.5], papers: { 1: [10, 10, 6.5, 6.5], 2: [7, 9.5, 9.5, 7.5], 3: [6, 6, 10.5, 10.5] } }),
  ...same('7182', { family: 'psychology', all: [31.5, 31.5, 37], papers: { 1: [12.5, 7.5, 13], 2: [8.5, 17.5, 8], 3: [10.5, 6.5, 16] } }),
  ...same('9PS0', { family: 'psychology', all: [32.5, 32.5, 37.5], papers: { 1: [13, 13.5, 10], 2: [13, 10.5, 10], 3: [7, 8, 16] } }),
  ...same('H567', { family: 'psychology', all: [32.5, 32.5, 37.5], papers: { 1: [10, 13, 8.5], 2: [14, 6, 16], 3: [8.5, 13.5, 13] } }),
  ...same('7517', { family: 'computing', all: [30, 28, 22], papers: { 1: [8, 12, 20], 2: [22, 16, 2] } }),
  ...same('H446', { family: 'computing', all: [36, 27, 17], papers: { 1: [21, 9, 10], 2: [15, 18, 7] } }),
]);

export type ObjectiveMix = { weights: Weights; definitions: string[] };

/** A course's objectives and their weights, for one paper when it is named ("Paper 2"), or null where there is no plan. */
export function objectiveMix(course: { name: string; tier?: string; paper?: string }): ObjectiveMix | null {
  const entry = COURSES.get(DOCUMENT_CODES.get(course.name) ?? '');
  if (!entry) return null;
  const paper = /\bpaper (\d)\b/i.exec(course.paper ?? '')?.[1];
  const weights = (paper && entry.papers?.[paper]) || (course.tier === 'Higher' && entry.higher) || entry.all;
  return { weights, definitions: OBJECTIVES[entry.family] };
}

/** `total` whole marks shared in the ratio of `weights` (largest remainder; a tie goes to the higher objective). */
export function share(total: number, weights: Weights): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!sum) return weights.map(() => 0);
  const exact = weights.map((w) => (total * w) / sum);
  const out = exact.map(Math.floor);
  const byRemainder = exact.map((x, i) => [x - out[i], i]).sort((a, b) => b[0] - a[0] || b[1] - a[1]);
  for (let left = total - out.reduce((a, b) => a + b, 0), k = 0; left > 0; left--, k++) out[byRemainder[k][1]]++;
  return out;
}

/** Under this many marks a question tests one objective; from LONG it can test all of them. */
const MIXED = 4;
const LONG = 9;

/**
 * The marks each question of a paper gives to each objective, so that the paper comes out at the
 * weighting. Longest first: an extended answer takes every objective in proportion, a medium one
 * pairs the highest objective still owed with whichever is owed most (or takes it whole, if
 * halves would leave some over), and the short questions fill in what is left, since two marks
 * are too few to evaluate anything. Deterministic, and in the order the marks came in.
 */
export function planObjectives(marks: number[], weights: Weights): number[][] {
  const owed = share(marks.reduce((a, b) => a + b, 0), weights);
  const plan: number[][] = marks.map(() => weights.map(() => 0));
  const give = (question: number, objective: number, n: number) => {
    const given = Math.min(n, owed[objective]);
    plan[question][objective] += given;
    owed[objective] -= given;
    return given;
  };
  const most = () => owed.reduce((best, n, i) => (n > owed[best] ? i : best), 0);
  const order = marks.map((_, i) => i).sort((a, b) => marks[b] - marks[a] || a - b);
  // Marks still to plan in questions long enough for the higher objectives.
  let room = marks.reduce((sum, n) => sum + (n >= MIXED ? n : 0), 0);
  for (const i of order) {
    let left = marks[i];
    if (left >= LONG) share(left, owed).forEach((n, objective) => (left -= give(i, objective, n)));
    else if (left >= MIXED) {
      const half = Math.ceil(left / 2);
      const top = owed.findLastIndex((n) => n >= half);
      if (top > 0) left -= give(i, top, owed[top] > room / 2 ? left : half);
    }
    if (marks[i] >= MIXED) room -= marks[i];
    while (left > 0) left -= give(i, most(), left);
  }
  return plan;
}

/** "AO2" or "AO2 ×3, AO3 ×3", as the prompt gives a question its objectives. */
export const planLabel = (split: number[]) => {
  const parts = split.flatMap((n, i) => (n > 0 ? [[`AO${i + 1}`, n] as const] : []));
  return parts.length === 1 ? parts[0][0] : parts.map(([name, n]) => `${name} ×${n}`).join(', ');
};

/**
 * One objective for each question of a free-form set, whose marks the model chooses, spread so
 * that any few consecutive questions stay near the weighting: a long set is written in parts.
 */
export function spreadObjectives(count: number, weights: Weights): number[] {
  const wanted = share(count, weights);
  const used = weights.map(() => 0);
  return Array.from({ length: count }, (_, at) => {
    const lag = wanted.map((n, i) => (used[i] < n ? (n * (at + 1)) / count - used[i] : -Infinity));
    const next = lag.reduce((best, n, i) => (n > lag[best] ? i : best), 0);
    used[next]++;
    return next;
  });
}

/** The prompt's rules for writing to the objectives a question is given. */
export const objectiveRules = ({ weights, definitions }: ObjectiveMix) => [
  "This course's real papers divide their marks between these assessment objectives:",
  ...definitions.flatMap((text, i) => (weights[i] > 0 ? [`- AO${i + 1}: ${text}.`] : [])),
  '- Every question is given its objective below. Its marks must be earned by doing that, whatever the command word: check each markScheme point against it, and rewrite the question if a student could score by repeating their notes.',
  '- For every objective except knowledge, the question text must first give the material to work on: a concrete situation, a method and its results, a data table, a claim to assess. A familiar textbook example does not count as a new context.',
  '- Where a question is given marks for several objectives ("AO2 ×3, AO3 ×3"), its markScheme awards that many marks for each.',
  '- assessmentObjective and skillsAssessed name the objective given (the one with most marks).',
];
