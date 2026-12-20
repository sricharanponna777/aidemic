import type { SupabaseClient } from '@supabase/supabase-js';
import type { PaperQuestion } from '@/types';
import { toStudentSafePaperQuestions, totalPaperMarks } from '@/lib/papers/studentSafePaper';
import { getSavedSpecEntry, getSavedSpecName, type UserSubject } from '@/lib/ai/subjectConfig';
import {
  getMajorTopicsForSubject,
  isEnglishLiteratureSubject,
  isPoetryCluster,
  getPoetryClusterPoems,
} from '@/lib/ai/majorTopics';
import { mapStudentSubjectRow, STUDENT_SUBJECT_SELECT, type StudentSubjectRow } from '@/lib/ai/studentSubjects';
import {
  FIXED_TOTAL,
  fixedMarkScheme,
  sameSettings,
  type Mock,
  type Paper,
  type RunView,
  type Topic,
} from './model';

export type Run = Omit<RunView, 'questions' | 'marks' | 'questionMarks'> & {
  questions: (PaperQuestion & { curriculumId: string })[];
  course: UserSubject;
  attemptId: string;
  seconds: number;
};
export type StoredMock = Omit<Mock, 'runs' | 'now'> & { runs: Record<string, Run> };
export class MockError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message);
  }
}

export async function courseTopics(db: SupabaseClient, userId: string, id: string) {
  const { data, error } = await db
    .from('student_subjects')
    .select('specification_id,' + STUDENT_SUBJECT_SELECT)
    .eq('user_id', userId)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new MockError('Subject not found.', 404);
  const row = data as unknown as StudentSubjectRow & { specification_id: string };
  const course = mapStudentSubjectRow(row);
  const spec = getSavedSpecName(course);
  if (fixedMarkScheme(course, []) !== null)
    return {
      course,
      topics: [
        { id: 'aqa-1', name: 'Paper 1 · Fiction and creative writing', children: [] },
        { id: 'aqa-2', name: 'Paper 2 · Viewpoints and perspectives', children: [] },
      ],
    };
  if (isEnglishLiteratureSubject(course, spec)) {
    const topics = (getSavedSpecEntry(course)?.options ?? []).map((name) => {
      const id = row.specification_id + '/' + name;
      const children = isPoetryCluster(name)
        ? getPoetryClusterPoems(name)
        : getMajorTopicsForSubject(course, name);
      return { id, name, children: children.map((child) => ({ id: id + '/' + child, name: child })) };
    });
    if (topics.length) return { course, topics };
  }
  const res = await db
    .from('topics')
    .select('id,name,subtopics(id,name,order_index)')
    .eq('specification_id', row.specification_id)
    .order('order_index');
  if (res.error) throw res.error;
  const topics: Topic[] = (res.data ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    children: t.subtopics.sort((a, b) => a.order_index - b.order_index).map((c) => ({ id: c.id, name: c.name })),
  }));
  return { course, topics };
}
export async function loadMock(db: SupabaseClient, userId: string, id: string) {
  const { data, error } = await db
    .from('timed_mocks')
    .select('id,version,title,student_subject_id,papers,runs')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new MockError('Mock not found.', 404);
  const mock = data as StoredMock;
  // Older JSON drafts stored only a question count. Keep generated papers intact.
  mock.papers = mock.papers.map((paper: Paper & { count?: number }) => {
    if (paper.totalMarks != null || !paper.count) return paper;
    const { count, ...rest } = paper;
    const run = mock.runs[paper.id];
    const fixed = paper.selected.some((id) => id === 'aqa-1' || id === 'aqa-2');
    return { ...rest, totalMarks: run ? totalPaperMarks(run.questions) : fixed ? FIXED_TOTAL : count * 4 };
  });
  return mock;
}
export async function updateMock(db: SupabaseClient, userId: string, mock: StoredMock) {
  const { title, papers, runs, version, id } = mock;
  const { data, error } = await db
    .from('timed_mocks')
    .update({ title, papers, runs, version: version + 1, updated_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', userId)
    .eq('version', version)
    .select('id')
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new MockError('This mock changed in another tab. Reopen it to load the latest version.', 409);
  mock.version++;
}
export function studentView(mock: StoredMock): Mock {
  const runs: Mock['runs'] = {};
  for (const [key, r] of Object.entries(mock.runs)) {
    const visible = r.state !== 'ready';
    runs[key] = {
      id: r.id,
      state: r.state,
      deadline: r.deadline,
      marks: totalPaperMarks(r.questions),
      questionMarks: r.questions.map((q) => q.marks),
      questions: visible ? toStudentSafePaperQuestions(r.questions) : [],
      source: visible ? r.source : '',
      answers: visible ? r.answers : [],
      report: r.state === 'marked' ? r.report : undefined,
    };
  }
  const { id, version, title, student_subject_id, papers } = mock;
  return { id, version, title, student_subject_id, papers, runs, now: Date.now() };
}
export function retainRuns(mock: StoredMock, papers: Paper[]) {
  const runs: StoredMock['runs'] = {};
  for (const old of mock.papers) {
    const run = mock.runs[old.id];
    if (!run) continue;
    const next = papers.find((p) => p.id === old.id);
    if (next && sameSettings(old, next)) runs[old.id] = run;
    else if (run.state === 'live' || run.state === 'locked')
      throw new MockError('Finish the current sitting before changing this paper.', 409);
  }
  return runs;
}

export function transition(
  run: Run,
  paper: Paper,
  action: 'start' | 'answers' | 'submit',
  raw: unknown,
  now: number
) {
  if (action === 'start') {
    if (run.state !== 'ready') throw new MockError('This sitting has already started.', 409);
    run.state = 'live';
    run.deadline = now + paper.minutes * 60000;
    return;
  }
  if (run.state !== 'live') throw new MockError('This sitting is no longer editable.', 409);
  if (now < run.deadline) {
    if (
      !Array.isArray(raw) ||
      raw.length !== run.questions.length ||
      raw.some((a) => typeof a !== 'string' || a.length > 5000 || a.includes('\0'))
    )
      throw new MockError('Invalid answers.');
    run.answers = raw;
    if (action === 'answers') return;
  }
  // Late requests can only seal previously saved answers.
  run.seconds = Math.min(
    paper.minutes * 60,
    Math.max(0, Math.round(paper.minutes * 60 - (run.deadline - now) / 1000))
  );
  run.state = run.answers.some((a) => a.trim()) ? 'locked' : 'unanswered';
}
