/**
 * Deck names are unique per user: a taken name is refused before any generation, and a name the
 * model chose is numbered. The deck is one request per round (parts gained nothing on the
 * production model, see the route).
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { harness, makeRequest, responsesReply } from '@/lib/testing/routeHarness';
import { POST } from './route';

vi.mock('@/lib/supabase-server', async () => (await import('@/lib/testing/routeHarness')).supabaseServerMock);
vi.mock('@/lib/supabase-admin', async () => (await import('@/lib/testing/routeHarness')).supabaseAdminMock);
vi.mock('next/server', async (importOriginal) =>
  (await import('@/lib/testing/routeHarness')).nextServerMock(await importOriginal()));

type ModelBody = { input?: Array<{ content: Array<{ text: string }> }>; messages?: Array<{ content: string }> };
const systemOf = (body: unknown) => (body as ModelBody).input?.[0]?.content[0]?.text ?? (body as ModelBody).messages?.[0]?.content ?? '';
const userOf = (body: unknown) => (body as ModelBody).input?.[1]?.content[0]?.text ?? (body as ModelBody).messages?.[1]?.content ?? '';
const COUNT = /Generate exactly (\d+) flashcards\./;
const countOf = (body: unknown) => Number(COUNT.exec(systemOf(body))?.[1] ?? 0);

const deck = (cardCount: number) => ({
  subject: 'biology',
  examBoard: 'aqa',
  examType: 'gcse',
  specification: 'AQA GCSE Biology',
  name: 'Respiration',
  prompt: 'Focus on the respiration equations and where each stage happens.',
  cardCount,
});

/** Answers each request with as many unique cards as it asked for, or 500 when `fails` says so. */
function model(fails: (user: string) => boolean = () => false) {
  let made = 0;
  harness.state.model = (_url, body) => {
    if (fails(userOf(body))) return Response.json({ error: { message: 'upstream error' } }, { status: 500 });
    const flashcards = Array.from({ length: countOf(body) }, () => ({ front: `Front ${made}`, back: `Back ${made++}`, tags: ['recall'] }));
    return responsesReply(JSON.stringify({ deckName: 'Respiration', flashcards }));
  };
}

beforeAll(() => {
  vi.stubEnv('AI_API_KEY', 'test-key');
  vi.stubEnv('AI_BASE_URL', 'https://model.harness.test/v1');
  vi.stubEnv('AI_MODEL', 'gpt-4.1-mini');
  vi.stubGlobal('fetch', harness.fetchStub);
});

afterAll(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

beforeEach(() => {
  harness.reset();
  harness.state.user = { id: '11111111-1111-4111-8111-111111111111' };
});

const generate = async (cardCount: number) => POST(await makeRequest('/api/ai/generate-flashcards', { body: deck(cardCount) }));

describe('POST /api/ai/generate-flashcards', () => {
  it('asks for the whole deck in one request', async () => {
    model();
    const res = await generate(12);
    expect(res.status).toBe(200);
    expect((await res.json()).created).toBe(12);
    expect(harness.state.modelCalls.map((call) => countOf(call.body))).toEqual([12]);
  });

  it('refuses a deck name already in use before any generation or quota charge', async () => {
    model();
    harness.state.respond = (query) =>
      query.table === 'flashcard_decks' && query.action === 'select' ? { data: { id: 'deck-1' }, error: null } : undefined;
    const res = await generate(12);
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain('You already have a deck called “Respiration”');
    expect(harness.state.modelCalls).toHaveLength(0);
    expect(harness.state.rpcs.some((call) => call.name === 'increment_ai_usage')).toBe(false);
  });

  it('numbers a name the model chose when the student already has a deck by that name', async () => {
    model();
    harness.state.respond = (query) => {
      const name = (query.values as Array<{ name?: string }> | undefined)?.[0]?.name;
      return query.table === 'flashcard_decks' && query.action === 'insert' && name === 'Respiration'
        ? { data: null, error: { code: '23505', message: 'duplicate key value violates unique constraint "deck_name_per_user"' } }
        : undefined;
    };
    const res = await POST(await makeRequest('/api/ai/generate-flashcards', { body: { ...deck(6), name: undefined } }));
    expect(res.status).toBe(200);
    const inserted = harness.state.queries.filter((query) => query.table === 'flashcard_decks' && query.action === 'insert');
    expect(inserted.map((query) => (query.values as Array<{ name: string }>)[0].name)).toEqual(['Respiration', 'Respiration (2)']);
  });
});
