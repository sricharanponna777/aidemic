import { afterEach, expect, it, vi } from 'vitest';
import { POST } from './route';

const owner = '00000000-0000-4000-8000-000000000001';
const subjectId = '00000000-0000-4000-8000-0000000000a1';
const otherSubject = '00000000-0000-4000-8000-0000000000a2';
const specId = '00000000-0000-4000-8000-0000000000b1';
const respirationId = '00000000-0000-4000-8000-0000000000c1';

const f = vi.hoisted(() => ({
  tables: {} as Record<string, Record<string, unknown>[]>,
  rpc: vi.fn(),
  classify: vi.fn(),
}));

/** Just enough of a query builder: flat `eq` filters, everything else passes through. */
const db = {
  auth: { getClaims: async () => ({ data: { claims: { sub: owner } }, error: null }) },
  rpc: f.rpc,
  from: (table: string) => {
    const filters: [string, unknown][] = [];
    const rows = () => (f.tables[table] ?? []).filter((row) => filters.every(([k, v]) => k.includes('.') || row[k] === v));
    const chain = {
      select: () => chain,
      eq: (key: string, value: unknown) => (filters.push([key, value]), chain),
      not: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => ({ data: rows()[0] ?? null, error: null }),
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: rows(), error: null }).then(resolve),
    };
    return chain;
  },
};
vi.mock('@/lib/supabase-server', () => ({ createClient: async () => db }));
vi.mock('@/lib/ai/classifySubtopic', () => ({ classifyQuestionsToSubtopics: f.classify }));

const resolve = async (body: object) => {
  const response = await POST(new Request('http://localhost/api/ai/resolve-weak-spot', { method: 'POST', body: JSON.stringify(body) }));
  return { status: response.status, body: await response.json() };
};

function seed() {
  f.tables = {
    student_subjects: [
      { id: subjectId, user_id: owner, specification_id: specId },
      { id: otherSubject, user_id: 'someone-else', specification_id: specId },
    ],
    subtopics: [{ id: respirationId, topics: { specification_id: specId } }],
    topics: [
      {
        specification_id: specId,
        name: 'Bioenergetics',
        subtopics: [
          { id: respirationId, name: 'Respiration', order_index: 1 },
          { id: 'photo', name: 'Photosynthesis', order_index: 0 },
        ],
      },
    ],
    mastery_events: [{ user_id: owner, subtopic_id: respirationId, raw_weakness_text: 'Oxygen debt after exercise' }],
  };
  f.rpc.mockResolvedValue({ data: [{ allowed: true, current_count: 1 }], error: null });
}

afterEach(() => vi.clearAllMocks());

it("places a subtopic the Learning Spine filed, in the student's own subject", async () => {
  seed();
  expect(await resolve({ subtopicId: respirationId })).toEqual({
    status: 200,
    body: { subjectId, topic: 'Bioenergetics', subtopic: 'Respiration' },
  });
  expect(f.rpc).not.toHaveBeenCalled();
});

it("places a marking tag through the student's own evidence without calling a model", async () => {
  seed();
  const found = await resolve({ subjectId, weakness: 'Oxygen debt after exercise' });
  expect(found.body).toEqual({ subjectId, topic: 'Bioenergetics', subtopic: 'Respiration' });
  expect(f.rpc).not.toHaveBeenCalled();
  expect(f.classify).not.toHaveBeenCalled();
});

it("asks the classifier to choose from the specification's own subtopics only when nothing else matched", async () => {
  seed();
  f.classify.mockResolvedValueOnce({ subtopicIds: ['photo'] });
  const found = await resolve({ subjectId, weakness: 'Limiting factors' });
  expect(found.body).toEqual({ subjectId, topic: 'Bioenergetics', subtopic: 'Photosynthesis' });
  expect(f.rpc).toHaveBeenCalledWith('increment_ai_usage', expect.objectContaining({ p_route: 'resolveWeakSpot' }));
  expect(f.classify).toHaveBeenCalledWith(
    [
      { id: 'photo', name: 'Bioenergetics — Photosynthesis' },
      { id: respirationId, name: 'Bioenergetics — Respiration' },
    ],
    ['Limiting factors']
  );

  // A tag the classifier declines comes back unplaced, not guessed.
  f.classify.mockResolvedValueOnce({ subtopicIds: [null] });
  expect((await resolve({ subjectId, weakness: 'Showing working' })).body).toEqual({ subjectId, topic: null, subtopic: null });
});

it("refuses another student's subject and a request with nothing to place", async () => {
  seed();
  expect((await resolve({ subjectId: otherSubject, weakness: 'Respiration' })).status).toBe(404);
  expect((await resolve({ subjectId, weakness: '  ' })).status).toBe(400);
  expect((await resolve({ subtopicId: 'not-a-uuid' })).status).toBe(400);
  expect(f.classify).not.toHaveBeenCalled();
});
