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
  it('grows with the question count and never drops below the old fixed 6,000', () => {
    expect(generationTokenBudget(1)).toBe(6000);
    expect(generationTokenBudget(5)).toBe(6000);
    // ~300 tokens a question plus overhead is what 20 actually needs.
    expect(generationTokenBudget(20)).toBeGreaterThanOrEqual(1500 + 20 * 300);
    expect(generationTokenBudget(10_000)).toBe(16_000);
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
