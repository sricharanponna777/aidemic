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
  for (const change of ['generate', 'print']) expect((await action(change)).status).toBe(409);
  expect((await action('submit', ['C'])).status).toBe(200);
  for (const change of ['generate', 'print']) expect((await action(change)).status).toBe(409);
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

/** Column defaults the database fills on insert. */
const DEFAULTS: Record<string, Record<string, unknown>> = {
  timed_mocks: { version: 1, runs: {}, kind: 'custom' },
};

/** Just enough of a Supabase table client for whole-flow tests: filters, writes and reads. */
function memoryTables(tables: Record<string, Record<string, unknown>[]>) {
  return (table: string) => {
    const filters: ((row: Record<string, unknown>) => boolean)[] = [];
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: Record<string, unknown> = {};
    const run = () => {
      const rows = (tables[table] ??= []);
      if (op === 'insert') {
        const row = { id: crypto.randomUUID(), ...structuredClone(DEFAULTS[table] ?? {}), ...structuredClone(payload) };
        rows.push(row);
        return [row];
      }
      const hit = rows.filter((row) => filters.every((keep) => keep(row)));
      if (op === 'update') for (const row of hit) Object.assign(row, structuredClone(payload));
      if (op === 'delete') tables[table] = rows.filter((row) => !hit.includes(row));
      return hit;
    };
    const chain = {
      select: () => chain,
      eq: (key: string, value: unknown) => (filters.push((row) => row[key] === value), chain),
      in: (key: string, values: unknown[]) => (filters.push((row) => values.includes(row[key])), chain),
      insert: (value: Record<string, unknown>) => ((op = 'insert'), (payload = value), chain),
      update: (value: Record<string, unknown>) => ((op = 'update'), (payload = value), chain),
      delete: () => ((op = 'delete'), chain),
      order: () => chain,
      maybeSingle: async () => ({ data: structuredClone(run()[0] ?? null), error: null }),
      single: async () => ({ data: structuredClone(run()[0] ?? null), error: null }),
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) =>
        Promise.resolve({ data: structuredClone(run()), error: null }).then(resolve, reject),
    };
    return chain;
  };
}

it('prints a mock paper server-side, marks the sheet as a mock and shows the result on the mock', async () => {
  vi.stubEnv('AI_API_KEY', 'test');
  const owner = crypto.randomUUID();
  const paper = { ...newPaper(1), selected: ['urban'], totalMarks: 1, minutes: 90 };
  const runId = crypto.randomUUID();
  const mockId = crypto.randomUUID();
  const tables: Record<string, Record<string, unknown>[]> = {
    user_profiles: [{ id: owner, role: 'student' }],
    timed_mocks: [
      {
        id: mockId,
        user_id: owner,
        student_subject_id: crypto.randomUUID(),
        title: 'Summer',
        version: 1,
        papers: [paper],
        runs: {
          [paper.id]: {
            id: runId,
            attemptId: crypto.randomUUID(),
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
                modelAnswer: 'London is a city',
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
      },
    ],
  };
  f.db.auth.getUser.mockResolvedValue({ data: { user: { id: owner } } });
  f.db.from.mockImplementation(memoryTables(tables));
  const post = (body: object) => new Request('http://localhost/api/mocks', { method: 'POST', body: JSON.stringify(body) });

  const printed = (await (await POST(post({ action: 'print', id: mockId, version: 1, paperId: paper.id, runId }))).json()) as Mock;
  const view = printed.runs[paper.id];
  expect(view.state).toBe('printed');
  expect(JSON.stringify(printed)).not.toMatch(/correctOption|One mark for A|London is a city/);
  const [sheet] = tables.printed_papers;
  expect(sheet).toMatchObject({
    id: view.printedPaperId,
    user_id: owner,
    timed_mock_id: mockId,
    attempt_mode: 'mock',
    duration_minutes: 90,
    status: 'printed',
    topic: 'Summer · Paper 1',
  });
  // The key the sheet is marked against stays on the row, which never reaches a browser as is.
  expect((sheet.questions_payload as { correctOption: string }[])[0].correctOption).toBe('A');
  // A printed paper is not a live sitting: it cannot be started on screen as well.
  expect((await POST(post({ action: 'start', id: mockId, version: 2, paperId: paper.id, runId }))).status).toBe(409);

  // The client asks for a practice attempt; the sheet says it is a mock.
  const marked = await mark(
    post({ paperId: sheet.id, attemptMode: 'practice', transcript: [{ questionIndex: 0, text: 'A', confidence: 1 }] })
  );
  expect(marked.status).toBe(200);
  expect(tables.exam_practice_attempts).toHaveLength(1);
  expect(tables.exam_practice_attempts[0]).toMatchObject({
    user_id: owner,
    attempt_mode: 'mock',
    answer_medium: 'paper',
    duration_minutes: 90,
  });

  const reopened = (await (await GET(new Request('http://localhost/api/mocks?id=' + mockId))).json()) as Mock;
  expect(reopened.runs[paper.id]).toMatchObject({ state: 'marked', answers: ['A'] });
  expect(reopened.runs[paper.id].report?.percentage).toBe(100);
});

it('discards a printed paper the mock could not record, and a mock paper whose sheet was deleted', async () => {
  const owner = crypto.randomUUID();
  const paper = { ...newPaper(1), selected: ['urban'], totalMarks: 1 };
  const runId = crypto.randomUUID();
  const mockId = crypto.randomUUID();
  const ready = {
    id: runId,
    attemptId: crypto.randomUUID(),
    course: { id: 'course', subject: 'geography', exam_type: 'gcse', exam_board: 'aqa' },
    state: 'ready',
    deadline: 0,
    seconds: 0,
    source: '',
    answers: [''],
    questions: [{ curriculumId: 'urban', questionType: 'open', question: 'Name a city.', marks: 1, options: [] }],
  };
  const tables: Record<string, Record<string, unknown>[]> = {
    user_profiles: [{ id: owner, role: 'student' }],
    timed_mocks: [{ id: mockId, user_id: owner, title: 'Summer', version: 1, papers: [paper], runs: { [paper.id]: ready } }],
  };
  f.db.auth.getUser.mockResolvedValue({ data: { user: { id: owner } } });
  const memory = memoryTables(tables);
  // Another tab saves the mock between the load and this write.
  f.db.from.mockImplementation((table: string) => {
    const chain = memory(table);
    if (table !== 'timed_mocks') return chain;
    const update = chain.update;
    chain.update = (value) => {
      tables.timed_mocks[0].version = 7;
      return update(value);
    };
    return chain;
  });
  const post = (body: object) => new Request('http://localhost/api/mocks', { method: 'POST', body: JSON.stringify(body) });
  expect((await POST(post({ action: 'print', id: mockId, version: 1, paperId: paper.id, runId }))).status).toBe(409);
  expect(tables.printed_papers).toEqual([]);

  // A run left pointing at a sheet that no longer exists goes back to being generated.
  tables.timed_mocks[0].runs = { [paper.id]: { ...ready, state: 'printed', printedPaperId: crypto.randomUUID() } };
  f.db.from.mockImplementation(memory);
  const reopened = (await (await GET(new Request('http://localhost/api/mocks?id=' + mockId))).json()) as Mock;
  expect(reopened.runs).toEqual({});
  // So does one that lost its sheet id, without failing the whole mock.
  tables.timed_mocks[0].runs = { [paper.id]: { ...ready, state: 'printed' } };
  const unlinked = await GET(new Request('http://localhost/api/mocks?id=' + mockId));
  expect(unlinked.status).toBe(200);
  expect(((await unlinked.json()) as Mock).runs).toEqual({});
});

it('refuses to generate, start or print a paper until the paper before it is marked', async () => {
  const owner = crypto.randomUUID();
  const one = { ...newPaper(1), selected: ['urban'], totalMarks: 1 };
  const two = { ...newPaper(2), selected: ['urban'], totalMarks: 1 };
  const runId = crypto.randomUUID();
  const mockId = crypto.randomUUID();
  const ready = (id: string) => ({
    id,
    attemptId: crypto.randomUUID(),
    course: { id: 'course', subject: 'geography', exam_type: 'gcse', exam_board: 'aqa' },
    state: 'ready',
    deadline: 0,
    seconds: 0,
    source: '',
    answers: [''],
    questions: [{ curriculumId: 'urban', questionType: 'open', question: 'Name a city.', marks: 1, options: [] }],
  });
  const tables: Record<string, Record<string, unknown>[]> = {
    user_profiles: [{ id: owner, role: 'student' }],
    timed_mocks: [
      { id: mockId, user_id: owner, title: 'Summer', version: 1, papers: [one, two], runs: { [two.id]: ready(runId) } },
    ],
  };
  f.db.auth.getUser.mockResolvedValue({ data: { user: { id: owner } } });
  f.db.from.mockImplementation(memoryTables(tables));
  const post = async (body: object) => {
    const response = await POST(new Request('http://localhost/api/mocks', { method: 'POST', body: JSON.stringify(body) }));
    return { status: response.status, body: await response.json() };
  };

  for (const action of ['generate', 'start', 'print']) {
    const refused = await post({ action, id: mockId, version: 1, paperId: two.id, runId });
    expect(refused).toEqual({ status: 409, body: { error: 'Please finish Paper 1 to unlock this paper.' } });
  }
  expect(tables.printed_papers ?? []).toEqual([]);
  expect(tables.timed_mocks[0]).toMatchObject({ version: 1, runs: { [two.id]: { state: 'ready' } } });

  // A sheet of Paper 1 waiting to be uploaded keeps Paper 2 locked.
  const runs = tables.timed_mocks[0].runs as Record<string, unknown>;
  runs[one.id] = { ...ready(crypto.randomUUID()), state: 'printed', printedPaperId: crypto.randomUUID() };
  tables.printed_papers = [{ id: (runs[one.id] as { printedPaperId: string }).printedPaperId, user_id: owner, status: 'printed' }];
  const waiting = await post({ action: 'start', id: mockId, version: 1, paperId: two.id, runId });
  expect(waiting.status).toBe(409);
  expect(waiting.body.error).toMatch(/^Upload your answers to Paper 1/);

  runs[one.id] = { ...ready(crypto.randomUUID()), state: 'marked' };
  const started = await post({ action: 'start', id: mockId, version: 1, paperId: two.id, runId });
  expect(started.status).toBe(200);
  expect((started.body as Mock).runs[two.id].state).toBe('live');
});

it('builds a full mock from the real papers, keeps its papers fixed and refuses one its syllabus has outgrown', async () => {
  const owner = crypto.randomUUID();
  const specId = crypto.randomUUID();
  const subjectId = crypto.randomUUID();
  const course = (spec: string, subject: string) => ({
    id: subjectId,
    user_id: owner,
    specification_id: specId,
    specifications: {
      name: spec,
      tier: 'Higher',
      subjects: { name: subject, exam_boards: { name: 'AQA', qualifications: { name: 'GCSE' } } },
    },
  });
  const topic = (name: string, order_index: number) => ({
    id: crypto.randomUUID(),
    specification_id: specId,
    name,
    order_index,
    subtopics: [0, 1, 2].map((i) => ({ id: crypto.randomUUID(), name: name + ' part ' + i, order_index: i })),
  });
  const tables: Record<string, Record<string, unknown>[]> = {
    user_profiles: [{ id: owner, role: 'student' }],
    student_subjects: [course('AQA GCSE Biology', 'Biology')],
    topics: [
      'Cell biology',
      'Organisation',
      'Infection and response',
      'Bioenergetics',
      'Homeostasis and response',
      'Inheritance, variation and evolution',
      'Ecology',
      'Required practical skills',
    ].map(topic),
  };
  f.db.auth.getUser.mockResolvedValue({ data: { user: { id: owner } } });
  f.db.from.mockImplementation(memoryTables(tables));
  const post = async (body: object) => {
    const response = await POST(new Request('http://localhost/api/mocks', { method: 'POST', body: JSON.stringify(body) }));
    return { status: response.status, body: await response.json() };
  };

  const template = await (await GET(new Request(`http://localhost/api/mocks?subject=${subjectId}&full=1`))).json();
  expect(template.papers.map((p: { marks: number; minutes: number }) => [p.marks, p.minutes])).toEqual([
    [100, 105],
    [100, 105],
  ]);

  // Whatever papers the client sends, the server builds the real ones.
  const created = await post({
    action: 'create-full',
    student_subject_id: subjectId,
    title: 'Biology full mock',
    papers: [{ ...newPaper(1), totalMarks: 5 }],
  });
  expect(created.status).toBe(200);
  const mock = created.body as Mock;
  expect(mock.kind).toBe('full');
  expect(mock.papers.map((p) => [p.name, p.totalMarks, p.minutes])).toEqual([
    ['Paper 1', 100, 105],
    ['Paper 2', 100, 105],
  ]);
  expect(tables.timed_mocks[0].kind).toBe('full');

  // A subtopic dropped from the syllabus after creation: the paper is no longer the real one.
  (tables.topics[0].subtopics as unknown[]).pop();
  const stale = await post({ action: 'generate', id: mock.id, version: mock.version, paperId: mock.papers[0].id });
  expect(stale.status).toBe(409);
  expect(stale.body.error).toMatch(/syllabus has changed/);

  // A syllabus with no option at all for a section of the real paper gets no full mock.
  tables.student_subjects = [course('AQA GCSE History', 'History')];
  tables.topics = ['Germany, 1890–1945: Democracy and dictatorship', 'Conflict and Tension in Asia, 1950–1975'].map(topic);
  const unchosen = await post({ action: 'create-full', student_subject_id: subjectId, title: 'History', choices: {} });
  expect(unchosen.status).toBe(409);
  expect(unchosen.body.error).toMatch(/missing part of its real papers/);
});

it('creates a mock only from papers that can be sat, then never edits or deletes it', async () => {
  const owner = crypto.randomUUID();
  const specId = crypto.randomUUID();
  const subjectId = crypto.randomUUID();
  const urban = crypto.randomUUID();
  const tables: Record<string, Record<string, unknown>[]> = {
    user_profiles: [{ id: owner, role: 'student' }],
    student_subjects: [
      {
        id: subjectId,
        user_id: owner,
        specification_id: specId,
        specifications: {
          name: 'AQA GCSE Geography',
          tier: null,
          subjects: { name: 'Geography', exam_boards: { name: 'AQA', qualifications: { name: 'GCSE' } } },
        },
      },
    ],
    topics: [{ id: urban, specification_id: specId, name: 'Urban issues', order_index: 0, subtopics: [] }],
  };
  f.db.auth.getUser.mockResolvedValue({ data: { user: { id: owner } } });
  f.db.from.mockImplementation(memoryTables(tables));
  const post = async (body: object) => {
    const response = await POST(new Request('http://localhost/api/mocks', { method: 'POST', body: JSON.stringify(body) }));
    return { status: response.status, body: await response.json() };
  };
  const one = { ...newPaper(1), selected: [urban] };
  const two = newPaper(2);

  const unset = await post({
    action: 'save', student_subject_id: subjectId, title: 'June', papers: [{ ...one, selected: [] }, two],
  });
  expect(unset).toEqual({
    status: 400,
    body: { error: 'Choose the topics for at least one paper before saving the mock.' },
  });
  expect(tables.timed_mocks ?? []).toEqual([]);

  const created = await post({
    action: 'save',
    student_subject_id: subjectId,
    title: 'June',
    papers: [one, { ...two, selected: [urban] }],
  });
  expect(created.status).toBe(200);
  const mock = created.body as Mock;
  const stored = structuredClone(tables.timed_mocks);

  const edited = await post({ action: 'save', id: mock.id, version: mock.version, title: 'July', papers: [one] });
  expect(edited.status).toBe(409);
  const deleted = await post({ action: 'delete', id: mock.id, version: mock.version });
  expect(deleted).toEqual({ status: 400, body: { error: 'Unknown action.' } });
  expect(tables.timed_mocks).toEqual(stored);

  // A paper saved without topics takes them once, when the paper before it is finished.
  const waiting = (await post({ action: 'save', student_subject_id: subjectId, title: 'May', papers: [one, two] }))
    .body as Mock;
  expect(waiting.papers[1].selected).toEqual([]);
  const row = tables.timed_mocks.find((m) => m.id === waiting.id)!;
  const choose = (paperId: string, selected: string[]) =>
    post({ action: 'topics', id: waiting.id, version: row.version, paperId, minutes: 60, totalMarks: 40, selected });
  expect(await choose(two.id, [urban])).toEqual({
    status: 409,
    body: { error: 'Please finish Paper 1 to unlock this paper.' },
  });
  expect((await choose(one.id, [urban])).status).toBe(409);
  row.runs = {
    [one.id]: { id: crypto.randomUUID(), state: 'unanswered', questions: [], answers: [], deadline: 0, source: '' },
  };
  expect((await choose(two.id, [])).status).toBe(400);
  expect((await choose(two.id, [crypto.randomUUID()])).status).toBe(400);
  const set = await choose(two.id, [urban]);
  expect(set.status).toBe(200);
  expect((set.body as Mock).papers).toEqual([one, { ...two, minutes: 60, totalMarks: 40, selected: [urban] }]);
  expect((await choose(two.id, [urban])).status).toBe(409);
});

it('refuses an early submit whose answer is irrelevant, and leaves the paper unmarked once time is up', async () => {
  const owner = crypto.randomUUID();
  const paper = { ...newPaper(1), selected: ['urban'], totalMarks: 1 };
  const runId = crypto.randomUUID();
  const mockId = crypto.randomUUID();
  const live = (deadline: number) => ({
    [paper.id]: {
      id: runId,
      attemptId: crypto.randomUUID(),
      course: { id: 'course', subject: 'geography', exam_type: 'gcse', exam_board: 'aqa' },
      state: 'live',
      deadline,
      seconds: 0,
      source: '',
      answers: ['cheese'],
      questions: [{ curriculumId: 'urban', questionType: 'open', question: 'Name a city.', marks: 1, options: [] }],
    },
  });
  const tables: Record<string, Record<string, unknown>[]> = {
    user_profiles: [{ id: owner, role: 'student' }],
    timed_mocks: [
      { id: mockId, user_id: owner, title: 'Summer', version: 1, papers: [paper], runs: live(Date.now() + 60000) },
    ],
  };
  f.db.auth.getUser.mockResolvedValue({ data: { user: { id: owner } } });
  f.db.from.mockImplementation(memoryTables(tables));
  let attempt = false;
  vi.stubGlobal('fetch', async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify({ verdicts: [{ item: 1, attempt }] }) } }] })
  );
  const submit = (answer: string) =>
    POST(
      new Request('http://localhost/api/mocks', {
        method: 'POST',
        body: JSON.stringify({
          action: 'submit', id: mockId, version: tables.timed_mocks[0].version, paperId: paper.id, runId, answers: [answer],
        }),
      })
    );
  const state = () => (tables.timed_mocks[0].runs as Mock['runs'])[paper.id].state;
  try {
    const refused = await submit('cheese');
    expect(refused.status).toBe(422);
    expect((await refused.json()).error).toMatch(/question 1 doesn't answer the question/);
    expect(state()).toBe('live');

    tables.timed_mocks[0].runs = live(Date.now() - 1);
    expect((await submit('cheese')).status).toBe(200);
    expect(state()).toBe('unanswered');

    attempt = true;
    tables.timed_mocks[0].runs = live(Date.now() + 60000);
    expect((await submit('Paris')).status).toBe(200);
    expect(state()).toBe('locked');
  } finally {
    vi.unstubAllGlobals();
  }
});
