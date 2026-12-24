import type { StudentSafePaperQuestion } from '@/types';
import { getLargestPaperMarks, type UserSubject } from '@/lib/ai/subjectConfig';

export const FIXED_TOTAL = 80;
/**
 * The most questions a mock paper may have: past any real paper's count (AQA GCSE Combined
 * Science's 70 marks run to about 35). Generation runs in batches at once, so a paper's
 * time does not grow with its length. Marking reads the same cap.
 */
export const MAX_QUESTIONS = 60;
/** The marks from which a question is an extended response, and may test two topics together. */
export const LINK_FROM = 6;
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

/**
 * AQA GCSE English Language's questions, as its two real papers set them (8700 specification,
 * checked 22 December 2026). Kept here rather than read from realPapers.ts, which the browser
 * does not load; realPapers.test.ts pins the two to each other.
 */
export function fixedMarkScheme(course: UserSubject, selected: string[]) {
  if (course.subject !== 'english language' || course.exam_board !== 'aqa' || course.exam_type !== 'gcse')
    return null;
  if (selected.length !== 1) return [];
  if (selected[0] === 'aqa-1') return [4, 8, 8, 20, 40];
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
  /** The day the school sits it (YYYY-MM-DD), counted down on the planner. Set at creation only. */
  date?: string;
};
/** `full`: every real paper of the course, built by the server and fixed once created. */
export type MockKind = 'custom' | 'full';
export type Draft = {
  title: string;
  student_subject_id: string;
  papers: Paper[];
  kind?: MockKind;
};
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
  /** `printed`: being sat on paper, through the printed paper `printedPaperId`. Not pending,
   *  since a sheet can sit on a desk for days, but the next paper stays locked until it is
   *  marked (`outOfOrder`). */
  state: 'ready' | 'live' | 'locked' | 'marked' | 'unanswered' | 'printed';
  printedPaperId?: string;
  marks: number;
  questionMarks: number[];
  deadline: number;
  questions: StudentSafePaperQuestion[];
  answers: string[];
  source: string;
  report?: Report;
  /** A language course's accented letters, offered beside the answer box. */
  characters?: string[];
  /** What each listening question's recording said ('' for any other question), once the paper is marked. */
  transcripts?: string[];
};
export type Mock = Draft & { id: string; version: number; runs: Record<string, RunView>; now: number };
export type Summary = Pick<Mock, 'id' | 'title' | 'version' | 'student_subject_id' | 'kind'> & {
  in_progress: boolean;
  /** The dated papers, in paper order. */
  schedule: { paper: string; date: string }[];
};
/** A paper's date from a request: null when none was given, undefined when it is not a
 *  real calendar date ("2027-02-30" parses as 2 March, so it must survive the round trip). */
export function scheduleDate(raw: unknown): string | null | undefined {
  if (raw == null || raw === '') return null;
  if (typeof raw !== 'string' || !/^2\d{3}-\d{2}-\d{2}$/.test(raw)) return undefined;
  const day = new Date(raw + 'T00:00:00Z');
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === raw ? raw : undefined;
}
/**
 * Why a mock's paper dates cannot be saved, or '' when they can. Papers are sat in order, so
 * no paper may be dated before an earlier one; two may share a day, and an undated paper is
 * skipped. `required` (every paper needs a date) and `today` (no past dates) are the setup
 * screens' rules: the server checks only the order, since only the client knows the round.
 */
export function datesProblem(papers: { name: string; date?: string | null }[], required = false, today?: string) {
  let last: { name: string; date: string } | undefined;
  for (const [i, p] of papers.entries()) {
    const name = p.name.trim() || 'Paper ' + (i + 1);
    if (!p.date) {
      if (required) return 'Choose a date for ' + name + '.';
      continue;
    }
    if (today && p.date < today) return 'Choose today or a later date for ' + name + '.';
    if (last && p.date < last.date) return name + ' can’t be before ' + last.name + ': papers are sat in order.';
    last = { name, date: p.date };
  }
  return '';
}
/** "Jan 15, 2027" (or, as a range, "Jan 15 – 22, 2027") for a YYYY-MM-DD day read with `calendarDay`. */
export const dayFormat = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' });
export const calendarDay = (iso: string) => new Date(iso + 'T00:00:00');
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
    : 'Please finish ' + before.name + ' to unlock this paper.';
}
/** The shortest and longest time a custom mock paper may be given: 35 minutes to 2 hours 15. */
export const MIN_MINUTES = 35;
export const MAX_MINUTES = 135;
/** The times offered in the list; the student can type any other whole minute between the limits. */
export const durations = [MIN_MINUTES, 45, 60, 75, 90, 105, 120, MAX_MINUTES];
export const validMinutes = (n: number) => Number.isInteger(n) && n >= MIN_MINUTES && n <= MAX_MINUTES;
/** "1 hr 45 min", for a list or a chip. */
export const shortTime = (minutes: number) =>
  [minutes >= 60 && Math.floor(minutes / 60) + ' hr', (minutes % 60 || minutes < 60) && (minutes % 60) + ' min']
    .filter(Boolean)
    .join(' ');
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

// Aim for four marks per question, expanding to cover more selections when possible, but
// never below two marks a question on average: a paper of one-mark items is not an exam.
// Shift some marks from early items to later ones for a mix of short and extended responses.
export function questionMarks(total: number, selections: number) {
  // The course's limit is checked where the paper is accepted; here any whole total plans.
  if (!Number.isInteger(total) || total < 1 || !selections) return [];
  return spreadMarks(
    total,
    Math.min(MAX_QUESTIONS, Math.max(1, Math.floor(total / 2)), Math.max(selections, Math.ceil(total / 4)))
  );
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
  // A paper averaging three marks a question or more ends on extended responses, as a real
  // one does. Where the spread above leaves none worth LINK_FROM, its shortest questions
  // give marks to its last one in eight until they are.
  if (base >= 3 && Math.max(...marks) < LINK_FROM) {
    let donor = 0;
    for (let end = count - 1; end >= count - Math.max(1, Math.floor(count / 8)); end--)
      while (marks[end] < LINK_FROM) {
        while (donor < end && marks[donor] <= 1) donor++;
        if (donor >= end) return marks;
        marks[donor]--;
        marks[end]++;
      }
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
  const slots = plan.map((marks, i) => ({ ...order[i % order.length], marks }));
  return markScheme ? slots : linkTopics(slots, order);
}

/**
 * Every other question worth LINK_FROM marks or more also tests a second topic: the next one
 * in the paper's order from a different topic, or failing that a different subtopic. Real
 * papers set their longer questions across topics like this, while their short questions
 * keep one focus. The first topic stays the question's curriculum id.
 */
export function linkTopics<S extends { id: string; topic: string; focus: string; marks: number }>(
  slots: S[],
  order: Omit<S, 'marks'>[]
): S[] {
  let long = 0;
  return slots.map((slot, i) => {
    if (slot.marks < LINK_FROM || long++ % 2) return slot;
    const at = i % order.length;
    const next = (match: (o: Omit<S, 'marks'>) => boolean) => {
      for (let step = 1; step < order.length; step++) {
        const other = order[(at + step) % order.length];
        if (match(other)) return other;
      }
      return null;
    };
    const other = next((o) => o.topic !== slot.topic) ?? next((o) => o.id !== slot.id);
    return other ? { ...slot, focus: slot.focus + '; linked with ' + other.focus } : slot;
  });
}

export function parsePapers(raw: unknown, topics: Topic[], course?: UserSubject): Paper[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > 12) return null;
  const valid = new Set(topics.flatMap(leaves).map((c) => c.id));
  const ids = new Set<string>();
  const papers: Paper[] = [];
  for (const p of raw) {
    const date = scheduleDate(p?.date);
    if (
      !p ||
      date === undefined ||
      !uuid(p.id) ||
      ids.has(p.id) ||
      typeof p.name !== 'string' ||
      !p.name.trim() ||
      p.name.length > 80 ||
      !validMinutes(p.minutes) ||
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
      ...(date ? { date } : {}),
    });
  }
  return papers;
}
/**
 * Whether a paper can be generated: its syllabus gives it at least one question. A mock
 * cannot be edited once it is created, so it is created only from papers that can be.
 */
export const sittable = (topics: Topic[], paper: Paper, course: UserSubject) =>
  allocate(topics, paper, fixedMarkScheme(course, paper.selected)).length > 0;
