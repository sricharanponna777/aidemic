import { afterEach, expect, it, vi } from 'vitest';
import { POST, GET } from './route';
import { POST as mark } from '../ai/mark-answers/route';
import { newPaper, type Mock } from '@/lib/mocks/model';
import type { StoredMock } from '@/lib/mocks/server';

const f = vi.hoisted(() => {
  const getUser = vi.fn();
  // mark-answers reads the session with getClaims(); answer it from the user getUser is mocked to.
  const getClaims = vi.fn(async () => {
    const user = (await getUser())?.data?.user;
    return user ? { data: { claims: { sub: user.id } }, error: null } : { data: null, error: null };
  });
  return { db: { from: vi.fn(), auth: { getUser, getClaims } }, award: vi.fn() };
});
vi.mock('@/lib/supabase-server', () => ({ createClient: async () => f.db }));
vi.mock('@/lib/supabase-admin', () => ({ createAdminClient: () => f.db, tryCreateAdminClient: () => f.db }));
vi.mock('@/lib/ai/rateLimit', () => ({
  checkAiRateLimit: async () => ({ allowed: true }),
  AI_DAILY_LIMITS: { markAnswers: 60 },
}));
vi.mock('@/lib/gamification/award', () => ({ awardXp: f.award }));
vi.mock('next/server', async (importOriginal) => ({ ...(await importOriginal<object>()), after: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

it('only marks locked answers from the owner, records a single result and restores that result on retry', async () => {
  vi.stubEnv('AI_API_KEY', 'test');
  const owner = crypto.randomUUID();
  const paper = { ...newPaper(2), selected: ['urban'], totalMarks: 1 };
  const runId = crypto.randomUUID(),
    attemptId = crypto.randomUUID();
  const row: StoredMock = {
    id: crypto.randomUUID(),
    student_subject_id: crypto.randomUUID(),
    title: 'January',
    version: 1,
    papers: [paper],
    runs: {
      [paper.id]: {
        id: runId,
        attemptId,
        course: { id: 'course', subject: 'geography', exam_type: 'gcse', exam_board: 'aqa' },
        state: 'ready',
        deadline: 0,
        seconds: 0,
        source: '',
        answers: [''],
        questions: [
          {
            curriculumId: 'urban',
            questionType: 'mcq',
            question: 'Which of these is a city?',
            options: ['London', 'France', 'Asia', 'Europe'],
            marks: 1,
            correctOption: 'A',
            modelAnswer: 'London',
            markScheme: ['One mark for A'],
            commandWord: 'Identify',
            isCalculation: false,
            sourceTitle: '',
            sourceUrl: '',
            skillsAssessed: [],
          },
        ],
      },
    },
  };
  const attempts: unknown[] = [];
  f.db.auth.getUser.mockResolvedValue({ data: { user: { id: owner } } });
  f.db.from.mockImplementation((table: string) => {
    const filters: Record<string, unknown> = {};
    let changes: object | undefined;
    const chain = {
      select: () => chain,
      eq: (key: string, val: unknown) => {
        filters[key] = val;
        return chain;
      },
      update: (val: object) => {
        changes = val;
        return chain;
      },
      insert: (val: object) => {
        attempts.push(val);
        return chain;
      },
      maybeSingle: async () => {
        if (table === 'user_profiles') return { data: { role: 'student' } };
        if (table === 'exam_practice_attempts') return { data: { id: attemptId } };
        expect(table).toBe('timed_mocks');
        if (filters.user_id !== owner || filters.id !== row.id) return { data: null };
        if (changes) {
          expect(filters.version).toBe(row.version);
          Object.assign(row, structuredClone(changes));
        }
        return { data: structuredClone(row) };
      },
    };
    return chain;
  });
  const url = 'http://localhost/api/mocks?id=' + row.id;
  const post = (body: object) => new Request(url, { method: 'POST', body: JSON.stringify(body) });
  const action = (action: string, answers?: string[]) =>
    POST(post({ action, id: row.id, version: row.version, paperId: paper.id, runId, answers }));
  const submit = () => mark(post({ mockId: row.id, mockPaperId: paper.id, runId, answers: ['A'], questions: [] }));
  // A previously generated paper retains its real marks, even if originally configured by count.
  Object.assign(row.papers[0], { totalMarks: undefined, count: 1 });
  const original = await GET(new Request(url));
  const preview = (await original.json()) as Mock;
  expect(preview.papers[0].totalMarks).toBe(1);
  expect(preview.runs[paper.id].questionMarks).toEqual([1]);
  expect(JSON.stringify(preview)).not.toContain('London');
  expect((await submit()).status).toBe(409);
  const started = (await (await action('start')).json()) as Mock;
  expect(started.runs[paper.id].questions[0]).not.toHaveProperty('correctOption');
  for (const change of ['save', 'generate', 'delete']) expect((await action(change)).status).toBe(409);
  expect((await action('submit', ['C'])).status).toBe(200);
  for (const change of ['save', 'generate', 'delete']) expect((await action(change)).status).toBe(409);
  const result = await submit();
  expect(result.status).toBe(200);
  expect((await result.json()).report.percentage).toBe(0);
  expect((await submit()).status).toBe(200);
  expect(attempts).toHaveLength(1);
  expect(attempts[0]).toMatchObject({
    id: attemptId,
    attempt_mode: 'mock',
    user_id: owner,
    answers_payload: ['C'],
    answer_medium: 'typed',
    duration_minutes: 45,
  });
  expect(f.award).toHaveBeenCalledTimes(1);
  f.db.auth.getUser.mockResolvedValue({ data: { user: { id: crypto.randomUUID() } } });
  expect((await GET(new Request(url))).status).toBe(404);
  expect((await submit()).status).toBe(404);
});

it('deletes only the chosen, inactive mock at the version the owner confirmed', async () => {
  const owner = crypto.randomUUID();
  const id = crypto.randomUUID();
  const row = { id, version: 3, title: 'June', papers: [newPaper(1)], runs: {} };
  const deleted = vi.fn();
  let changedDuringDelete = false;
  f.db.from.mockImplementation((table: string) => {
    const filters: Record<string, unknown> = {};
    let deleting = false;
    const query = {
      select: () => query,
      eq: (field: string, value: unknown) => {
        filters[field] = value;
        return query;
      },
      delete: () => {
        deleting = true;
        return query;
      },
      maybeSingle: async () => {
        if (table === 'user_profiles') return { data: { role: 'student' } };
        expect(table).toBe('timed_mocks');
        if (filters.user_id !== owner || filters.id !== id) return { data: null };
        if (!deleting) return { data: structuredClone(row) };
        expect(filters).toEqual({ user_id: owner, id, version: 3, in_progress: false });
        if (changedDuringDelete) return { data: null };
        deleted(id);
        return { data: { id } };
      },
    };
    return query;
  });
  const remove = (version: number) =>
    POST(
      new Request('http://localhost/api/mocks', {
        method: 'POST',
        body: JSON.stringify({ action: 'delete', id, version }),
      })
    );
  f.db.auth.getUser.mockResolvedValue({ data: { user: { id: crypto.randomUUID() } } });
  expect((await remove(3)).status).toBe(404);
  f.db.auth.getUser.mockResolvedValue({ data: { user: { id: owner } } });
  expect((await remove(2)).status).toBe(409);
  changedDuringDelete = true;
  expect((await remove(3)).status).toBe(409);
  expect(deleted).not.toHaveBeenCalled();
  changedDuringDelete = false;
  const response = await remove(3);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ id });
  expect(deleted).toHaveBeenCalledExactlyOnceWith(id);
});
