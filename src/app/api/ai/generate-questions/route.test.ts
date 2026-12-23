/**
 * The output budget and what happens when a reply is cut off at it.
 *
 * Production generated 19 questions inside a fixed 6,000-token cap and cut off 20 -- the
 * UI maximum -- every time, after ~85 s, because the chat fallback resent the same
 * oversized request and stopped at the same place.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { harness } from '@/lib/testing/routeHarness';
import { createStageTimer } from '@/lib/ai/timing';
import { generateQuestionSet, generationTokenBudget, isGenerationFailure } from './route';

const COUNT = /questions contains exactly (\d+) items/;
const PART = /part (\d+) of (\d+) of one (\d+)-question set/;

const payload = (questionCount: number) => ({
  subject: 'biology',
  examBoard: 'aqa',
  examType: 'gcse',
  specification: 'AQA GCSE Biology',
  topic: 'Cell biology',
  questionCount,
  allowMcq: false,
  allowCalculation: false,
  allowPlot: false,
  allowDiagram: false,
  useOnlineResources: false,
});

const ctx = () => ({ supabase: harness.client as never, userId: 'user', timer: createStageTimer('generate-questions-test') });

/**
 * A provider that, like a real one, stops at its output limit when asked for more than
 * `fits`, and answers 500 to any request `fails` picks out.
 */
function provider(fits: number, fails: (body: string) => boolean = () => false, repeats = false) {
  vi.stubEnv('AI_BASE_URL', 'https://openrouter.ai/api/v1');
  vi.stubEnv('AI_API_KEY', 'test-key');
  vi.stubEnv('AI_MODEL', 'test-model');
  const requested: number[] = [];
  const bodies: string[] = [];
  let made = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url: unknown, init?: RequestInit) => {
      const body = String(init?.body);
      const count = Number(COUNT.exec(body)?.[1] ?? 0);
      requested.push(count);
      bodies.push(body);
      if (fails(body)) return Response.json({ error: { message: 'upstream error' } }, { status: 500 });
      if (count > fits) {
        return Response.json({
          choices: [{ finish_reason: 'length', message: { content: '{"sourceMaterial":"","questions":[{"question":"Desc' } }],
        });
      }
      // With `repeats`, every part opens with the same question in slightly different words.
      const part = Number(PART.exec(body)?.[1] ?? 0);
      const questions = Array.from({ length: count }, (_, i) => ({
        questionType: 'open',
        question:
          repeats && part > 0 && i === 0
            ? `Explain why breathing rate stays high for ${['', 'several', 'a few', 'some'].at(part)} minutes after vigorous exercise ends.`
            : `Describe the role of organelle ${made++} in a plant cell.`,
        marks: 2,
        commandWord: 'Describe',
        markScheme: ['Names the organelle', 'States its role'],
        modelAnswer: 'A full-mark answer.',
      }));
      return Response.json({
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ sourceMaterial: '', questions }) } }],
      });
    })
  );
  return { requested, bodies };
}

const partOf = (body: string) => Number(PART.exec(body)?.[1] ?? 0);
const searches = (body: string) => body.includes('openrouter:web_search');

afterEach(() => {
  harness.reset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('generation output budget', () => {
  it('grows with the question count, on top of room for the model to reason', () => {
    // The old fixed 6,000 is the floor for the reply, plus 8,000 for reasoning: a mock
    // batch at 6,000 in all was cut off after about a thousand tokens of JSON.
    expect(generationTokenBudget(1)).toBe(14_000);
    expect(generationTokenBudget(5)).toBe(14_000);
    // ~300 tokens a question plus overhead is what 20 actually needs, before reasoning.
    expect(generationTokenBudget(20)).toBeGreaterThanOrEqual(8_000 + 1500 + 20 * 300);
    expect(generationTokenBudget(10_000)).toBe(24_000);
  });

  it('grows with a mock batch’s marks', () => {
    // Five 9-mark AQA GCSE Maths questions used up to 10,698 tokens on the production model.
    expect(generationTokenBudget(5, 45)).toBeGreaterThanOrEqual(1.5 * 10_698);
    // A batch of short questions keeps the flat budget.
    expect(generationTokenBudget(5, 15)).toBe(14_000);
    // The heaviest batch any course can plan: five 16-mark OCR A-Level Computer Science questions.
    expect(generationTokenBudget(5, 80)).toBeGreaterThan(generationTokenBudget(5, 45));
  });

  it('halves a request cut off at the output limit instead of resending it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { requested } = provider(2);
    const result = await generateQuestionSet(payload(8), ctx());
    expect(isGenerationFailure(result) ? result.error : '').toBe('');
    if (isGenerationFailure(result)) return;
    expect(result.questionCount).toBe(8);
    expect(new Set(result.questions.map((q) => q.question)).size).toBe(8);
    // Cut off at 8, halved to 4 and 4, each cut off and halved again -- never the same 8 twice.
    expect(requested.sort((a, b) => b - a)).toEqual([8, 4, 4, 2, 2, 2, 2]);
  });
});

describe('generation in parts', () => {
  it('writes a 20-question set as five parts at once, each on its own slice', async () => {
    const { requested, bodies } = provider(20);
    const result = await generateQuestionSet(payload(20), ctx());
    expect(isGenerationFailure(result) ? result.error : '').toBe('');
    if (isGenerationFailure(result)) return;
    expect(result.questionCount).toBe(20);
    expect(requested).toEqual([4, 4, 4, 4, 4]);
    expect(bodies.map(partOf).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(bodies.every((body) => PART.exec(body)?.[2] === '5' && PART.exec(body)?.[3] === '20')).toBe(true);
  });

  it('asks for the whole set in one request when AI_PARALLEL_PARTS is off', async () => {
    const { requested, bodies } = provider(20);
    vi.stubEnv('AI_PARALLEL_PARTS', 'off');
    await generateQuestionSet(payload(20), ctx());
    expect(requested).toEqual([20]);
    expect(bodies.some((body) => PART.test(body))).toBe(false);
  });

  it('asks for a set of up to 10 questions in one request, with no part instruction', async () => {
    const { requested, bodies } = provider(20);
    await generateQuestionSet(payload(10), ctx());
    expect(requested).toEqual([10]);
    expect(bodies.some((body) => PART.test(body))).toBe(false);
  });

  it('searches the web from the first part only', async () => {
    const { bodies } = provider(20);
    await generateQuestionSet({ ...payload(20), useOnlineResources: true }, ctx());
    expect(bodies.filter(searches).map(partOf)).toEqual([1]);
  });

  it('drops a question one part repeats from another, and backfills it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { requested } = provider(20, () => false, true);
    const result = await generateQuestionSet(payload(12), ctx());
    expect(isGenerationFailure(result) ? result.error : '').toBe('');
    if (isGenerationFailure(result)) return;
    expect(result.questionCount).toBe(12);
    expect(result.questions.filter((q) => q.question.includes('breathing rate'))).toHaveLength(1);
    // Three parts of 4; parts 2 and 3 repeat part 1's opener, so one backfill asks for 2.
    expect(requested).toEqual([4, 4, 4, 2]);
  });

  it('backfills a part that fails instead of failing the whole set', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { requested } = provider(20, (body) => partOf(body) === 2);
    const result = await generateQuestionSet(payload(12), ctx());
    expect(isGenerationFailure(result) ? result.error : '').toBe('');
    if (isGenerationFailure(result)) return;
    expect(result.questionCount).toBe(12);
    // Three parts of 4; the second fails and one backfill asks for its 4.
    expect(requested).toEqual([4, 4, 4, 4]);
  });
});

describe('no topic', () => {
  const POOLED = /Pool topic \d+/g;
  const india = { subject: 'physics', examBoard: 'cbse', examType: 'cbse-12', specification: '', topic: '' };
  const pool = Array.from({ length: 24 }, (_, i) => `Pool topic ${i + 1}`);

  it('generates a set without asking the model whether an empty topic is on the course', async () => {
    const { bodies } = provider(20);
    const generate = globalThis.fetch;
    // What the production model answered on 23 December 2026, to every blank-topic set.
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) =>
        String(init?.body).includes('genuinely assessable')
          ? Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{"valid": false, "reason": "No topic provided."}' } }] })
          : generate(url, init)
      )
    );
    const result = await generateQuestionSet({ ...payload(5), topic: '' }, ctx());
    expect(isGenerationFailure(result) ? result.error : '').toBe('');
    expect(bodies).toHaveLength(1);
  });

  it('writes each question on its own topic from the pool, in the order given', async () => {
    const { bodies } = provider(20);
    await generateQuestionSet({ ...payload(6), ...india, topicPool: pool }, ctx());
    expect(bodies[0].match(POOLED)).toEqual(pool.slice(0, 6));
  });

  it('gives each part of a long set different topics instead of a slice to choose', async () => {
    const { requested, bodies } = provider(20);
    const result = await generateQuestionSet({ ...payload(20), ...india, topicPool: pool }, ctx());
    expect(isGenerationFailure(result) ? result.error : '').toBe('');
    expect(requested).toEqual([4, 4, 4, 4, 4]);
    const topics = bodies.map((body) => body.match(POOLED) ?? []);
    expect(topics.every((part) => part.length === 4)).toBe(true);
    expect(new Set(topics.flat()).size).toBe(20);
    expect(bodies.some((body) => body.includes('only on slice'))).toBe(false);
  });

  it('keeps only the course’s own topics, as a typed topic is held to them', async () => {
    const { bodies } = provider(20);
    await generateQuestionSet({ ...payload(2), topic: '', topicPool: ['Rotational dynamics', 'Cell biology', 'Ecology'] }, ctx());
    expect(bodies[0]).toContain('1. Cell biology');
    expect(bodies[0]).toContain('2. Ecology');
    expect(bodies[0]).not.toContain('Rotational dynamics');
  });
});

describe('topic check', () => {
  it('leaves the model room to think before its verdict, and refuses a topic it rejects', async () => {
    vi.stubEnv('AI_BASE_URL', 'https://openrouter.ai/api/v1');
    vi.stubEnv('AI_API_KEY', 'test-key');
    vi.stubEnv('AI_MODEL', 'test-model');
    const checks: Array<{ max_tokens?: number }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: unknown, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body)) as { max_tokens?: number; messages?: Array<{ content?: string }> };
        if (!body.messages?.[0]?.content?.includes('genuinely assessable')) {
          return Response.json({ error: { message: 'generation must not start' } }, { status: 500 });
        }
        checks.push(body);
        return Response.json({
          choices: [{ finish_reason: 'stop', message: { content: '{"valid": false, "reason": "Rotational dynamics is Class 11."}' } }],
        });
      })
    );

    // An India course has no built-in topic list, so the topic goes to the model.
    const result = await generateQuestionSet(
      { ...payload(5), subject: 'physics', examBoard: 'cbse', examType: 'cbse-12', specification: '', topic: 'Rotational dynamics' },
      ctx()
    );

    expect(checks).toHaveLength(1);
    // At 80 the production model spent 74 tokens thinking and stopped at `{"valid`, which read
    // as a pass: no topic was ever refused.
    expect(checks[0].max_tokens).toBeGreaterThanOrEqual(1_000);
    expect(result).toEqual({ error: 'Rotational dynamics is Class 11.', status: 400 });
  });
});
