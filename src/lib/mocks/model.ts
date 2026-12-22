import type { StudentSafePaperQuestion } from '@/types';
import { getLargestPaperMarks, type UserSubject } from '@/lib/ai/subjectConfig';

export const FIXED_TOTAL = 80;
export const MAX_QUESTIONS = 20;
/** The limit where the app does not know a course's real papers (India's courses): 1.5 × 80. */
export const MAX_TOTAL = 120;

/**
 * The most marks a mock paper may carry: one and a half times the course's largest real paper
 * (AQA GCSE Maths: 80 -> 120; AQA GCSE Biology: 100 -> 150; OCR A-Level Computer Science:
 * 140 -> 210), or MAX_TOTAL where that paper is not known.
 */
export const maxTotalMarks = (course?: UserSubject | null) => {
  const largest = course ? getLargestPaperMarks(course) : 0;
  return largest ? Math.floor(largest * 1.5) : MAX_TOTAL;
};
export const validMarks = (n: number, course?: UserSubject | null) =>
  Number.isInteger(n) && n >= 1 && n <= maxTotalMarks(course);

/** AQA GCSE English Language's syllabus as mocks see it: one fixed format per paper. */
export const AQA_ENGLISH_LANGUAGE_PAPERS: Topic[] = [
  { id: 'aqa-1', name: 'Paper 1 · Fiction and creative writing', children: [] },
  { id: 'aqa-2', name: 'Paper 2 · Viewpoints and perspectives', children: [] },
];

export function fixedMarkScheme(course: UserSubject, selected: string[]) {
  if (course.subject !== 'english language' || course.exam_board !== 'aqa' || course.exam_type !== 'gcse')
    return null;
  if (selected.length !== 1) return [];
  if (selected[0] === 'aqa-1') return [1, 1, 1, 1, 8, 8, 20, 40];
  if (selected[0] === 'aqa-2') return [4, 8, 12, 16, 40];
  return [];
}

export type Choice = { id: string; name: string };
export type Topic = Choice & { children: Choice[] };
export type Paper = {
  id: string;
  name: string;
  minutes: number;
  totalMarks: number;
  selected: string[];
  /** A full mock's paper: its index in the course's REAL_PAPERS entry. Built by the server only. */
  real?: number;
  /** A full mock's paper: the topic ids chosen for each option block, keyed by block key. */
  choices?: Record<string, string[]>;
};
/** `full`: every real paper of the course, built by the server and fixed once created. */
export type MockKind = 'custom' | 'full';
export type Draft = { title: string; student_subject_id: string; papers: Paper[]; kind?: MockKind };
export type Report = {
  totalMarksAwarded: number;
  totalAvailableMarks: number;
  percentage: number;
  summary: string;
  markedAnswers: {
    questionIndex: number;
    marksAwarded: number;
    maxMarks: number;
    feedback: string;
    exemplarAnswer: string;
  }[];
};
export type RunView = {
  id: string;
  /** `printed`: being sat on paper, through the printed paper `printedPaperId`. Not pending:
   *  a sheet can sit on a desk for days without blocking edits to the mock's other papers,
   *  though the next paper stays locked until it is marked (`outOfOrder`). */
  state: 'ready' | 'live' | 'locked' | 'marked' | 'unanswered' | 'printed';
  printedPaperId?: string;
  marks: number;
  questionMarks: number[];
  deadline: number;
  questions: StudentSafePaperQuestion[];
  answers: string[];
  source: string;
  report?: Report;
};
export type Mock = Draft & { id: string; version: number; runs: Record<string, RunView>; now: number };
export type Summary = Pick<Mock, 'id' | 'title' | 'version' | 'student_subject_id' | 'kind'> & {
  in_progress: boolean;
};
export function pendingPaper(mock: { papers: Paper[]; runs: Record<string, Pick<RunView, 'state'>> }) {
  return mock.papers.find((paper) => {
    const state = mock.runs[paper.id]?.state;
    return state === 'live' || state === 'locked';
  });
}
/**
 * Papers are sat in order: each one waits for the paper before it, and the first waits for
 * none. A paper is done once it has a result, marked or submitted blank. A printed sheet is
 * done only once it is uploaded and marked, because printing shows every question: counting
 * it would let a student print the whole mock at once. Returns why `paperId` cannot be
 * generated, started or printed yet, or null when it can.
 */
export function outOfOrder(
  mock: { papers: Pick<Paper, 'id' | 'name'>[]; runs: Record<string, Pick<RunView, 'state'>> },
  paperId: string
) {
  const before = mock.papers[mock.papers.findIndex((p) => p.id === paperId) - 1];
  const state = before && mock.runs[before.id]?.state;
  if (!before || state === 'marked' || state === 'unanswered') return null;
  return state === 'printed'
    ? 'Upload your answers to ' + before.name + ' and have them marked to unlock this paper.'
    : 'Finish ' + before.name + ' to unlock this paper.';
}
export const durations = [30, 45, 60, 90];
/** "1 hour 45 minutes", the way a real paper's cover states its time allowed. */
export function timeAllowed(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const part = (n: number, unit: string) => n + ' ' + unit + (n === 1 ? '' : 's');
  return [hours && part(hours, 'hour'), (rest || !hours) && part(rest, 'minute')].filter(Boolean).join(' ');
}
export const uuid = (v: unknown): v is string =>
  typeof v === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v);
export const newPaper = (num: number, course?: UserSubject): Paper => ({
  id: crypto.randomUUID(),
  name: 'Paper ' + num,
  minutes: 45,
  totalMarks: course && fixedMarkScheme(course, []) !== null ? FIXED_TOTAL : 30,
  selected: [],
});
export const leaves = (topic: Topic): Choice[] => (topic.children.length ? topic.children : [topic]);
export const union = (ids: string[], more: string[]) => [...new Set([...ids, ...more])];
export const changeSelection = (ids: string[], more: string[], checked: boolean) =>
  checked ? union(ids, more) : ids.filter((id) => !more.includes(id));

// Aim for four marks per question, expanding to cover more selections when possible.
// Shift some marks from early items to later ones for a mix of short and extended responses.
export function questionMarks(total: number, selections: number) {
  // The course's limit is checked where the paper is accepted; here any whole total plans.
  if (!Number.isInteger(total) || total < 1 || !selections) return [];
  return spreadMarks(total, Math.min(MAX_QUESTIONS, total, Math.max(selections, Math.ceil(total / 4))));
}

/** `total` marks over exactly `count` questions, short ones first and extended ones last. */
export function spreadMarks(total: number, count: number) {
  if (!Number.isInteger(total) || !Number.isInteger(count) || total < 1 || count < 1 || count > total) return [];
  const base = Math.floor(total / count);
  const marks = Array.from({ length: count }, (_, i) => base + Number(i >= count - (total % count)));
  for (let i = 0; i < Math.floor(count / 3); i++) {
    const end = count - i - 1;
    const shift = Math.min(Math.floor(base / 2), 40 - marks[end]);
    marks[i] -= shift;
    marks[end] += shift;
  }
  return marks;
}

// Visit each parent once per round, exhausting unseen children before repeating.
export function allocate(topics: Topic[], paper: Paper, markScheme: number[] | null = null) {
  const groups = topics
    .map((t) =>
      leaves(t)
        .filter((c) => paper.selected.includes(c.id))
        .map((c) => ({
          id: c.id,
          topic: t.name,
          focus: c.id === t.id ? t.name : t.name + ' — ' + c.name,
        }))
    )
    .filter((g) => g.length);
  const order: (typeof groups)[number][number][] = [];
  for (let depth = 0; order.length < paper.selected.length; depth++) {
    const round = groups.flatMap((g) => (g[depth] ? [g[depth]] : []));
    if (!round.length) break;
    order.push(...round);
  }
  if (!order.length) return [];
  const plan = markScheme ?? questionMarks(paper.totalMarks, order.length);
  return plan.map((marks, i) => ({ ...order[i % order.length], marks }));
}

export function parsePapers(raw: unknown, topics: Topic[], course?: UserSubject): Paper[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > 12) return null;
  const valid = new Set(topics.flatMap(leaves).map((c) => c.id));
  const ids = new Set<string>();
  const papers: Paper[] = [];
  for (const p of raw) {
    if (
      !p ||
      !uuid(p.id) ||
      ids.has(p.id) ||
      typeof p.name !== 'string' ||
      !p.name.trim() ||
      p.name.length > 80 ||
      !durations.includes(p.minutes) ||
      !validMarks(p.totalMarks, course) ||
      (course && fixedMarkScheme(course, []) !== null && p.totalMarks !== FIXED_TOTAL) ||
      !Array.isArray(p.selected) ||
      p.selected.length > valid.size ||
      p.selected.some((id: unknown) => typeof id !== 'string' || !valid.has(id))
    )
      return null;
    ids.add(p.id);
    papers.push({
      id: p.id,
      name: p.name.trim(),
      minutes: p.minutes,
      totalMarks: p.totalMarks,
      selected: union([], p.selected),
    });
  }
  return papers;
}
export function sameSettings(a: Paper, b: Paper) {
  return (
    a.minutes === b.minutes &&
    a.totalMarks === b.totalMarks &&
    a.selected.length === b.selected.length &&
    a.selected.every((id) => b.selected.includes(id))
  );
}
