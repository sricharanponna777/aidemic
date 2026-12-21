/**
 * Every API handler, fed the same hostile input.
 *
 * Each route is driven through the shared harness (src/lib/testing/routeHarness.ts),
 * which fakes Supabase, the AI provider and after(). The assertions are the
 * contract every route must meet whatever it does:
 *   - signed out → 401, whatever the body;
 *   - a body that is not a JSON object, or has the wrong types → a 4xx, with no
 *     model call and no charge against the daily AI quota;
 *   - NUL, lone surrogates or a megabyte of regex-hostile text → never a 500,
 *     and an answer within a few seconds;
 *   - a path id that is not a UUID → a 4xx;
 *   - a provider failure never leaks the provider's own error text.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { harness, invoke, makeRequest } from '@/lib/testing/routeHarness';

vi.mock('@/lib/supabase-server', async () => (await import('@/lib/testing/routeHarness')).supabaseServerMock);
vi.mock('@/lib/supabase-admin', async () => (await import('@/lib/testing/routeHarness')).supabaseAdminMock);
vi.mock('next/server', async (importOriginal) =>
  (await import('@/lib/testing/routeHarness')).nextServerMock(await importOriginal<object>())
);
vi.mock('@supabase/ssr', async () => {
  const { harness: h } = await import('@/lib/testing/routeHarness');
  return { createServerClient: () => h.client };
});
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined, getAll: () => [], set: () => undefined, delete: () => undefined }),
  headers: async () => new Headers(),
}));
vi.mock('@/lib/ipRateLimit', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  checkIpRateLimit: async () => true,
}));

type Handler = (request: Request, context?: { params: Promise<Record<string, string>> }) => Promise<Response>;
type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';

interface RouteCase {
  path: string;
  method: Method;
  load: () => Promise<Record<string, unknown>>;
  params?: Record<string, string>;
  /** Parses a JSON request body. */
  body?: boolean;
  /** 'user' = a signed-in Supabase session; 'public' = none needed; 'secret' = x-api-key. */
  auth?: 'user' | 'public' | 'secret';
}

const ID = '00000000-0000-4000-8000-0000000000a1';
const USER = { id: '00000000-0000-4000-8000-00000000beef', email: 'student@school.sch.uk' };

const ROUTES: RouteCase[] = [
  { path: '/api/ai/blurt-review', method: 'POST', load: () => import('./ai/blurt-review/route'), body: true },
  { path: '/api/ai/exam-coach', method: 'POST', load: () => import('./ai/exam-coach/route'), body: true },
  { path: '/api/ai/generate-class-summary', method: 'POST', load: () => import('./ai/generate-class-summary/route'), body: true },
  { path: '/api/ai/generate-flashcards', method: 'POST', load: () => import('./ai/generate-flashcards/route'), body: true },
  { path: `/api/ai/generate-notes?videoId=${ID}`, method: 'GET', load: () => import('./ai/generate-notes/route') },
  { path: '/api/ai/generate-notes', method: 'POST', load: () => import('./ai/generate-notes/route'), body: true },
  { path: `/api/ai/generate-podcast?podcastId=${ID}`, method: 'GET', load: () => import('./ai/generate-podcast/route') },
  { path: '/api/ai/generate-podcast', method: 'POST', load: () => import('./ai/generate-podcast/route'), body: true },
  { path: '/api/ai/generate-questions', method: 'POST', load: () => import('./ai/generate-questions/route'), body: true },
  { path: '/api/ai/mark-answers', method: 'POST', load: () => import('./ai/mark-answers/route'), body: true },
  { path: '/api/ai/study-chat', method: 'POST', load: () => import('./ai/study-chat/route'), body: true },
  { path: '/api/ai/transcribe-scan', method: 'POST', load: () => import('./ai/transcribe-scan/route'), body: true },
  { path: '/api/assignments/generate', method: 'POST', load: () => import('./assignments/generate/route'), body: true },
  { path: `/api/assignments/${ID}`, method: 'GET', load: () => import('./assignments/[assignmentId]/route'), params: { assignmentId: ID } },
  { path: '/api/auth/reset-password', method: 'POST', load: () => import('./auth/reset-password/route'), body: true, auth: 'public' },
  { path: '/api/auth', method: 'POST', load: () => import('./auth/route'), body: true, auth: 'public' },
  { path: '/api/email/bulk', method: 'POST', load: () => import('./email/bulk/route'), body: true, auth: 'secret' },
  { path: '/api/email/welcome', method: 'POST', load: () => import('./email/welcome/route') },
  { path: '/api/flashcards/review', method: 'POST', load: () => import('./flashcards/review/route'), body: true },
  { path: '/api/mastery/self-rating', method: 'POST', load: () => import('./mastery/self-rating/route'), body: true },
  { path: '/api/mastery/self-rating', method: 'DELETE', load: () => import('./mastery/self-rating/route'), body: true },
  { path: '/api/papers', method: 'POST', load: () => import('./papers/route'), body: true },
  { path: '/api/papers', method: 'GET', load: () => import('./papers/route') },
  { path: `/api/papers/${ID}/pages`, method: 'POST', load: () => import('./papers/[paperId]/pages/route'), params: { paperId: ID }, body: true },
  { path: `/api/papers/${ID}/pages?pageId=${ID}`, method: 'DELETE', load: () => import('./papers/[paperId]/pages/route'), params: { paperId: ID } },
  { path: `/api/papers/${ID}`, method: 'GET', load: () => import('./papers/[paperId]/route'), params: { paperId: ID } },
  { path: `/api/papers/${ID}`, method: 'DELETE', load: () => import('./papers/[paperId]/route'), params: { paperId: ID } },
  { path: '/api/questions/generate', method: 'POST', load: () => import('./questions/generate/route'), body: true },
  { path: '/api/review-queue/answer', method: 'POST', load: () => import('./review-queue/answer/route'), body: true },
  { path: '/api/review-queue/next', method: 'POST', load: () => import('./review-queue/next/route'), body: true },
  {
    path: `/api/teacher/assignment-attempts/${ID}/override`,
    method: 'PATCH',
    load: () => import('./teacher/assignment-attempts/[attemptId]/override/route'),
    params: { attemptId: ID },
    body: true,
  },
];

const label = (route: RouteCase) => `${route.method} ${route.path.split('?')[0]}`;
const PROVIDER_DETAIL = 'PROVIDER-INTERNAL-DETAIL-7f3a';

/** Field names the routes read, every one given a value of the wrong type. */
const WRONG_TYPES = {
  topic: 5, subject: 5, examBoard: 5, examType: [], concept: {}, specification: 5, prompt: 5, paper: [],
  messages: null, questions: [null, 5, 'q'], answers: 5, title: 5, dueDate: 'tomorrow', questionCount: 'abc',
  cardCount: {}, classes: [null, 5], className: 5, weakTopics: 'x', topWeaknesses: [{ subjects: [5] }],
  rating: 5, quality: '3', option: 5, pageIndex: {}, storagePath: 5, paperId: 5, assignmentId: 5, classId: 5,
  topicId: 'not-a-uuid', subtopicId: 5, learningObjectiveId: [], cardId: {}, deckId: 5, itemId: [], marks: 'x',
  overrides: 'x', brainDump: 5, duration: 'abc', flashcardId: 'x', name: 5, description: 5, totalAttempts: '5',
  access_token: 5, refresh_token: {}, email: 5, to: 5, template: 5, data: 5, mode: 5, length: 'long', voice: 5,
};

const NUL = '\u0000';
const LONE = '\uD83D';
/** Plausible values with NUL bytes and lone surrogates in every string. */
const NUL_BODY = {
  topic: `Cells${NUL}`, subject: 'biology', examBoard: 'aqa', examType: 'gcse', concept: `Cells${LONE}`,
  specification: `AQA GCSE Biology${NUL}`, messages: [{ role: 'user', content: `Explain cells${NUL}${LONE}` }],
  name: `Deck${NUL}`, description: `About cells${LONE}`, title: `Homework${NUL}`,
  brainDump: `Cells have a nucleus, a membrane and mitochondria${NUL}${LONE} and ribosomes.`,
  questions: [{ questionType: 'open', question: `Describe a cell${NUL}`, marks: 2, markScheme: [`nucleus${LONE}`], modelAnswer: `A cell${NUL}` }],
  answers: [`It has a nucleus${NUL}${LONE}`], rating: 'green', email: `a${NUL}@example.com`,
  access_token: `tok${NUL}`, refresh_token: `ref${LONE}`,
};

const HOSTILE = '<!--'.repeat(250_000); // 1 MB of the quadratic case for safe()
const HUGE_BODY = {
  topic: HOSTILE, subject: 'biology', examBoard: 'aqa', examType: 'gcse', concept: HOSTILE, specification: HOSTILE,
  messages: [{ role: 'user', content: HOSTILE }], brainDump: HOSTILE, prompt: HOSTILE, title: HOSTILE,
  questions: [{ questionType: 'open', question: HOSTILE, marks: 2, markScheme: [HOSTILE], modelAnswer: HOSTILE }],
  answers: [`<b>${HOSTILE}</b>`],
};

const isClientError = (status: number) => status >= 400 && status < 500;
const chargedQuota = () => harness.state.rpcs.some((call) => call.name === 'increment_ai_usage');

async function call(route: RouteCase, body?: unknown, extraHeaders: Record<string, string> = {}) {
  const mod = await route.load();
  const handler = mod[route.method] as Handler;
  const headers = route.auth === 'secret' ? { 'x-api-key': 'boundary-secret', ...extraHeaders } : extraHeaders;
  const request = await makeRequest(route.path, { method: route.method, body, headers });
  return invoke(handler, request, route.params);
}

const saved: Record<string, string | undefined> = {};
const ENV = {
  AI_API_KEY: 'test-key',
  AI_BASE_URL: 'https://model.harness.test/v1',
  AI_MODEL: 'gpt-4.1-mini',
  TTS_API_KEY: 'test-key',
  TTS_BASE_URL: 'https://tts.harness.test/v1',
  NEXT_PUBLIC_SUPABASE_URL: 'https://project.harness.test',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-key',
  SUPABASE_SERVICE_ROLE_KEY: 'service-key',
  BULK_EMAIL_SECRET: 'boundary-secret',
  APP_URL: 'https://app.harness.test',
};

beforeAll(() => {
  for (const [name, value] of Object.entries(ENV)) {
    saved[name] = process.env[name];
    process.env[name] = value;
  }
  vi.stubGlobal('fetch', harness.fetchStub);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});

afterAll(() => {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

beforeEach(() => {
  harness.reset();
  harness.state.user = USER;
  // A provider that answers 200 with prose instead of JSON, and an error body
  // carrying a marker that must never reach the client.
  harness.state.model = (url) =>
    url.includes('/audio/')
      ? new Response(PROVIDER_DETAIL, { status: 500 })
      : new Response(JSON.stringify({ error: { message: PROVIDER_DETAIL } }), { status: 500 });
});

describe.each(ROUTES.filter((route) => route.auth !== 'public' && route.auth !== 'secret'))('$method $path', (route) => {
  it('answers 401 when signed out, whatever the body', async () => {
    harness.state.user = null;
    const result = await call(route, route.body ? 'null' : undefined);
    expect(result.threw, `${label(route)} threw`).toBeUndefined();
    expect(result.status, `${label(route)} → ${result.text.slice(0, 160)}`).toBe(401);
    expect(harness.state.modelCalls).toHaveLength(0);
    expect(chargedQuota()).toBe(false);
  });
});

const BAD_BODIES: Array<[string, string]> = [
  ['malformed JSON', '{"topic":'],
  ['a literal null', 'null'],
  ['an array', '[]'],
  ['a bare string', '"abc"'],
  ['a number', '42'],
  ['wrong field types', JSON.stringify(WRONG_TYPES)],
];

describe.each(ROUTES.filter((route) => route.body))('$method $path with a bad body', (route) => {
  it.each(BAD_BODIES)('rejects %s with a 4xx, before any model call or quota charge', async (_name, body) => {
    const result = await call(route, body);
    expect(result.threw, `${label(route)} threw`).toBeUndefined();
    expect(isClientError(result.status), `${label(route)} answered ${result.status}: ${result.text.slice(0, 200)}`).toBe(true);
    expect(harness.state.modelCalls, `${label(route)} called the model`).toHaveLength(0);
    expect(chargedQuota(), `${label(route)} charged the AI quota`).toBe(false);
  });

  it('never answers 500 for NUL bytes or lone surrogates', async () => {
    const result = await call(route, NUL_BODY);
    expect(result.threw, `${label(route)} threw`).toBeUndefined();
    expect(result.status, `${label(route)} → ${result.text.slice(0, 200)}`).not.toBe(500);
    expect(result.text).not.toContain(PROVIDER_DETAIL);
  });

  it('answers a megabyte of regex-hostile text quickly and without a 500', async () => {
    const started = performance.now();
    const result = await call(route, HUGE_BODY);
    const elapsed = performance.now() - started;
    expect(result.threw, `${label(route)} threw`).toBeUndefined();
    expect(result.status, `${label(route)} → ${result.text.slice(0, 200)}`).not.toBe(500);
    expect(elapsed, `${label(route)} took ${Math.round(elapsed)} ms`).toBeLessThan(3000);
  }, 30_000);
});

describe.each(ROUTES.filter((route) => route.params))('$method $path with a bad id', (route) => {
  it('answers a 4xx for an id that is not a UUID', async () => {
    const params = Object.fromEntries(Object.keys(route.params ?? {}).map((key) => [key, "1' OR '1'='1"]));
    const mod = await route.load();
    const request = await makeRequest(route.path.replace(ID, 'not-a-uuid'), {
      method: route.method,
      body: route.body ? { pageIndex: 0, storagePath: 'x', overrides: [] } : undefined,
    });
    const result = await invoke(mod[route.method] as Handler, request, params);
    expect(result.threw, `${label(route)} threw`).toBeUndefined();
    expect(isClientError(result.status), `${label(route)} answered ${result.status}: ${result.text.slice(0, 200)}`).toBe(true);
  });
});

describe('POST /api/auth', () => {
  it('answers 401, not 500, when Supabase refuses the tokens', async () => {
    const route = ROUTES.find((r) => r.path === '/api/auth')!;
    const result = await call(route, { access_token: 'expired', refresh_token: 'expired' });
    expect(result.status).toBe(401);
    expect(result.text).not.toContain('Refresh Token');
  });

  it('refuses a cross-site form post', async () => {
    const route = ROUTES.find((r) => r.path === '/api/auth')!;
    const result = await call(route, '{"access_token":"a","refresh_token":"b"}', {
      'content-type': 'text/plain',
      origin: 'https://evil.example',
    });
    expect(result.status).toBe(403);
  });

  it.each([
    // `next start` rebuilds request.url from its bind address (localhost) whatever host the
    // browser used; the first version of this check compared against it and refused these.
    ['a host other than the bind address', { host: '127.0.0.1:3100', origin: 'http://127.0.0.1:3100' }],
    ['a request forwarded by a proxy', { host: 'internal:8080', 'x-forwarded-host': 'aidemic.example', origin: 'https://aidemic.example' }],
  ])('accepts its own page from %s', async (_name, headers) => {
    const route = ROUTES.find((r) => r.path === '/api/auth')!;
    const result = await call(route, { access_token: 'expired', refresh_token: 'expired' }, headers);
    // Past the origin check: the harness's Supabase then refuses the tokens.
    expect(result.status).toBe(401);
  });

  it.each([
    ['an opaque origin', { origin: 'null' }],
    ['a look-alike host', { host: 'aidemic.example', origin: 'https://aidemic.example.evil.example' }],
  ])('refuses %s', async (_name, headers) => {
    const route = ROUTES.find((r) => r.path === '/api/auth')!;
    const result = await call(route, { access_token: 'a', refresh_token: 'b' }, headers);
    expect(result.status).toBe(403);
  });
});
