import type { StudentSafePaperQuestion } from '@/types';
import type { UserSubject } from '@/lib/ai/subjectConfig';

export const FIXED_TOTAL = 80;
export const MAX_QUESTIONS = 20;
export const MAX_TOTAL = MAX_QUESTIONS * 40;
export const validMarks = (n: number) => Number.isInteger(n) && n >= 1 && n <= MAX_TOTAL;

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
export type Paper = { id: string; name: string; minutes: number; totalMarks: number; selected: string[] };
export type Draft = { title: string; student_subject_id: string; papers: Paper[] };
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
  state: 'ready' | 'live' | 'locked' | 'marked' | 'unanswered';
  marks: number;
  questionMarks: number[];
  deadline: number;
  questions: StudentSafePaperQuestion[];
  answers: string[];
  source: string;
  report?: Report;
};
export type Mock = Draft & { id: string; version: number; runs: Record<string, RunView>; now: number };
export type Summary = Pick<Mock, 'id' | 'title' | 'version' | 'student_subject_id'> & { in_progress: boolean };
export function pendingPaper(mock: { papers: Paper[]; runs: Record<string, Pick<RunView, 'state'>> }) {
  return mock.papers.find((paper) => {
    const state = mock.runs[paper.id]?.state;
    return state === 'live' || state === 'locked';
  });
}
export const durations = [30, 45, 60, 90];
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

export function moveSelections(papers: Paper[], from: string, to: string, selected: string[], remove: boolean) {
  return papers
    .filter((p) => !remove || p.id !== from)
    .map((p) => {
      if (p.id === to) return { ...p, selected: union(p.selected, selected) };
      if (p.id === from) return { ...p, selected: changeSelection(p.selected, selected, false) };
      return p;
    });
}

// Aim for four marks per question, expanding to cover more selections when possible.
// Shift some marks from early items to later ones for a mix of short and extended responses.
export function questionMarks(total: number, selections: number) {
  if (!validMarks(total) || !selections) return [];
  const count = Math.min(MAX_QUESTIONS, total, Math.max(selections, Math.ceil(total / 4)));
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
      !validMarks(p.totalMarks) ||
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
