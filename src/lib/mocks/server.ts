import type { SupabaseClient } from '@supabase/supabase-js';
import type { PaperQuestion } from '@/types';
import { toStudentSafePaperQuestions, totalPaperMarks } from '@/lib/papers/studentSafePaper';
import { generatePaperCode } from '@/lib/papers/paperCode';
import { findMissingAnswers, missingAnswerMessage } from '@/lib/lowEffort';
import { getSavedSpecEntry, getSavedSpecLabel, getSavedSpecName, type UserSubject } from '@/lib/ai/subjectConfig';
import {
  getMajorTopicsForSubject,
  isEnglishLiteratureSubject,
  isPoetryCluster,
  getPoetryClusterPoems,
} from '@/lib/ai/majorTopics';
import { mapStudentSubjectRow, STUDENT_SUBJECT_SELECT, type StudentSubjectRow } from '@/lib/ai/studentSubjects';
import { ACCENTS, isLanguageSubject } from '@/lib/curriculum/languages';
import {
  AQA_ENGLISH_LANGUAGE_PAPERS,
  FIXED_TOTAL,
  fixedMarkScheme,
  uuid,
  type Mock,
  type Paper,
  type Report,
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
    .select('specification_id,exam_series,' + STUDENT_SUBJECT_SELECT)
    .eq('user_id', userId)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new MockError('Subject not found.', 404);
  const row = data as unknown as StudentSubjectRow & { specification_id: string; exam_series: string | null };
  const course = { ...mapStudentSubjectRow(row), exam_series: row.exam_series };
  const spec = getSavedSpecName(course);
  if (fixedMarkScheme(course, []) !== null) return { course, topics: structuredClone(AQA_ENGLISH_LANGUAGE_PAPERS) };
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
    .select('id,version,title,student_subject_id,papers,runs,kind')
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
  await resolvePrintedRuns(db, userId, mock);
  return mock;
}

/**
 * A printed run's result lives on its printed paper, not on the mock. mark-answers marks
 * the sheet like any other paper and never writes timed_mocks, so a paper being marked
 * cannot race a mock open in another tab. Read the result back here: a marked sheet marks
 * the run, and a deleted sheet -- or one whose attempt has since been deleted -- discards
 * the run, so the paper can be generated afresh. Either is persisted with the next write.
 */
async function resolvePrintedRuns(db: SupabaseClient, userId: string, mock: StoredMock) {
  const printed = Object.entries(mock.runs).filter(([, run]) => run.state === 'printed');
  if (!printed.length) return;
  // An id that is not a uuid would fail the whole query, and with it the mock.
  const ids = printed.flatMap(([, run]) => (uuid(run.printedPaperId) ? [run.printedPaperId] : []));
  const sheets = ids.length
    ? await db.from('printed_papers').select('id,status,attempt_id').eq('user_id', userId).in('id', ids)
    : { data: [], error: null };
  if (sheets.error) throw sheets.error;
  const byId = new Map(
    ((sheets.data ?? []) as { id: string; status: string; attempt_id: string | null }[]).map((s) => [s.id, s])
  );
  const attemptIds = [...byId.values()].flatMap((s) => (s.status === 'marked' && s.attempt_id ? [s.attempt_id] : []));
  const attempts = new Map<string, { marking_report: Report; answers_payload: unknown }>();
  if (attemptIds.length) {
    const rows = await db
      .from('exam_practice_attempts')
      .select('id,marking_report,answers_payload')
      .eq('user_id', userId)
      .in('id', attemptIds);
    if (rows.error) throw rows.error;
    for (const row of (rows.data ?? []) as { id: string; marking_report: Report; answers_payload: unknown }[])
      attempts.set(row.id, row);
  }
  for (const [key, run] of printed) {
    const sheet = byId.get(run.printedPaperId ?? '');
    if (sheet?.status !== 'marked') {
      if (!sheet) delete mock.runs[key];
      continue;
    }
    const attempt = sheet.attempt_id ? attempts.get(sheet.attempt_id) : undefined;
    if (!attempt?.marking_report) {
      delete mock.runs[key];
      continue;
    }
    const answers = attempt.answers_payload;
    run.state = 'marked';
    run.report = attempt.marking_report;
    if (Array.isArray(answers) && answers.length === run.questions.length) run.answers = answers.map(String);
  }
}

/**
 * Turn a ready run into a printed paper. The row is built here from the stored questions
 * -- answer key included, because marking reads it from the row -- so the key never
 * travels through the browser. Marks are copied as they are: the practice generator's
 * coercePaperQuestions caps a question at 30 marks, and a mock's extended response can
 * carry 40 (AQA GCSE English Language Q5).
 */
export async function printRun(db: SupabaseClient, userId: string, mock: StoredMock, paper: Paper, run: Run) {
  if (run.state !== 'ready') throw new MockError('This paper has already been started.', 409);
  const row = {
    user_id: userId,
    subject: run.course.subject,
    exam_board: run.course.exam_board,
    exam_type: run.course.exam_type,
    topic: (mock.title + ' · ' + paper.name).slice(0, 300),
    specification: getSavedSpecLabel(run.course) || null,
    source_material: run.source || null,
    questions_payload: run.questions,
    status: 'printed',
    timed_mock_id: mock.id,
    attempt_mode: 'mock',
    duration_minutes: paper.minutes,
  };
  const insert = () =>
    db
      .from('printed_papers')
      .insert({ ...row, paper_code: generatePaperCode() })
      .select('id')
      .maybeSingle();
  let inserted = await insert();
  // 23505 is a unique violation, which here can only be the paper code.
  if (inserted.error?.code === '23505') inserted = await insert();
  if (inserted.error || !inserted.data) throw inserted.error ?? new Error('Printed paper was not created.');
  run.state = 'printed';
  run.printedPaperId = inserted.data.id as string;
  return run.printedPaperId;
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
      printedPaperId: r.printedPaperId,
      deadline: r.deadline,
      marks: totalPaperMarks(r.questions),
      questionMarks: r.questions.map((q) => q.marks),
      questions: visible ? toStudentSafePaperQuestions(r.questions) : [],
      source: visible ? r.source : '',
      answers: visible ? r.answers : [],
      report: r.state === 'marked' ? r.report : undefined,
      ...(isLanguageSubject(r.course?.subject) ? { characters: ACCENTS[r.course.subject] } : {}),
      // A recording's transcript holds its answers, so it is shown only once the paper is marked.
      ...(r.state === 'marked' && r.questions.some((q) => q.transcript)
        ? { transcripts: r.questions.map((q) => q.transcript ?? '') }
        : {}),
    };
  }
  const { id, version, title, student_subject_id, papers } = mock;
  return { id, version, title, student_subject_id, papers, runs, kind: mock.kind ?? 'custom', now: Date.now() };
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
      // Editor HTML, so longer than the text it holds: room for an English essay of about 2,000 words.
      raw.some((a) => typeof a !== 'string' || a.length > 20000 || a.includes('\0'))
    )
      throw new MockError('Invalid answers.');
    run.answers = raw;
    if (action === 'answers') return;
    const missing = findMissingAnswers(run.questions, run.answers);
    if (missing.length > 0) throw new MockError(missingAnswerMessage(missing));
  }
  // Late requests can only seal previously saved answers.
  run.seconds = Math.min(
    paper.minutes * 60,
    Math.max(0, Math.round(paper.minutes * 60 - (run.deadline - now) / 1000))
  );
  // Time ran out: a paper is marked only if every question has a real answer.
  run.state = findMissingAnswers(run.questions, run.answers).length === 0 ? 'locked' : 'unanswered';
}
