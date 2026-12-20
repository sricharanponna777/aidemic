import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { generateMock } from './generate';
import { allocate, newPaper } from './model';

const course = {
  id: 'course',
  subject: 'geography',
  exam_type: 'gcse',
  exam_board: 'aqa',
  spec_name: 'AQA GCSE Geography',
} as const;
const topics = [
  { id: 'urban', name: 'Urban issues', children: [] },
  {
    id: 'field',
    name: 'Fieldwork',
    children: [
      { id: 'data', name: 'Data analysis' },
      { id: 'risk', name: 'Risk assessment' },
    ],
  },
];
const paper = { ...newPaper(2), totalMarks: 4, selected: ['urban', 'data'] };
const queries = {
  select: () => queries,
  eq: () => queries,
  order: () => queries,
  limit: () => queries,
  ilike: () => queries,
  data: [],
};
const client = {
  from: () => queries,
  rpc: async () => ({ data: [{ allowed: true, current_count: 1 }] }),
} as unknown as SupabaseClient;
function provider(flags: boolean[][]) {
  vi.stubEnv('AI_BASE_URL', 'https://openrouter.ai/api/v1');
  vi.stubEnv('AI_API_KEY', 'test-key');
  vi.stubEnv('AI_MODEL', 'test-model');
  const questions = ['Explain a challenge of urban growth.', 'Explain how to analyse a fieldwork dataset.'].map(
    (question) => ({
      questionType: 'open',
      question,
      marks: 2,
      markScheme: ['Award a mark for a reason'],
      commandWord: 'Explain',
      modelAnswer: 'An example response.',
    })
  );
  const prompts: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (_url, init) => {
      const prompt = JSON.parse(init.body).messages;
      const verify = prompt[0].content.includes('Review exam questions');
      if (!verify) prompts.push(prompt[1].content);
      return Response.json({
        choices: [
          {
            message: {
              content: JSON.stringify(verify ? { matches: flags.shift() } : { questions, sourceMaterial: '' }),
            },
          },
        ],
      });
    })
  );
  return prompts;
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
describe('mock question generation', () => {
  it('recovers from a truncated batch without repeating earlier work or changing the 100-mark plan', async () => {
    provider([]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const longPaper = { ...paper, totalMarks: 100 };
    const plan = allocate(topics, longPaper);
    const calls: number[] = [];
    let verified = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url, init) => {
        const { messages } = JSON.parse(init.body);
        if (messages[0].content.includes('Review exam questions')) {
          const { items, previous } = JSON.parse(messages[1].content);
          expect(previous).toHaveLength(verified);
          verified += items.length;
          return Response.json({
            choices: [{ message: { content: JSON.stringify({ matches: items.map(() => true) }) } }],
          });
        }
        calls.push(verified);
        if (calls.length === 2) {
          return Response.json({
            choices: [
              { finish_reason: 'length', message: { content: '{"questions":[{"markScheme":["private-key-text' } },
            ],
          });
        }
        const requests = [...String(messages[1].content).matchAll(/^(\d+)\. .+? \[(\d+) marks\]$/gm)];
        const questions = requests.map((match, i) => ({
          questionType: 'open',
          question: 'Explain the change at site ' + (verified + i) + '.',
          marks: Number(match[2]),
          commandWord: 'Explain',
          markScheme: ['Credit a valid explanation.'],
          modelAnswer: 'A model explanation.',
        }));
        return Response.json({
          choices: [{ message: { content: JSON.stringify({ questions, sourceMaterial: '' }) } }],
        });
      })
    );
    const run = await generateMock(client, 'student', course, topics, longPaper);
    expect(calls).toEqual([0, 5, 5, 10, 15]);
    expect(verified).toBe(20);
    expect(run.questions.map((q) => [q.curriculumId, q.marks])).toEqual(plan.map((s) => [s.id, s.marks]));
    expect(run.questions.reduce((sum, q) => sum + q.marks, 0)).toBe(100);
    expect(run.answers).toHaveLength(20);
    expect(run.deadline).toBe(0);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('private-key-text');
  });
  it('returns a retryable error when the provider keeps returning broken JSON', async () => {
    provider([]);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ choices: [{ message: { content: '{"questions":[' } }] }))
    );
    await expect(generateMock(client, 'student', course, topics, paper)).rejects.toMatchObject({ status: 502 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it('uses the saved course, rejects off-topic questions and keeps the timer stopped', async () => {
    const prompts = provider([
      [true, false],
      [true, true],
    ]);
    const run = await generateMock(client, 'student', course, topics, paper);
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain('1. Urban issues [2 marks]');
    expect(prompts[0]).toContain('2. Fieldwork — Data analysis');
    expect(prompts[0]).not.toContain('Risk assessment');
    expect(run.questions.map((q) => q.curriculumId)).toEqual(['urban', 'data']);
    expect(run.questions.reduce((sum, q) => sum + q.marks, 0)).toBe(paper.totalMarks);
    expect(run).toMatchObject({ deadline: 0, state: 'ready', answers: ['', ''] });
  });
  it('refuses an incomplete or out-of-scope set after bounded retries', async () => {
    const prompts = provider([[true], [false, false]]);
    await expect(generateMock(client, 'student', course, topics, paper)).rejects.toThrow(
      'Could not fill every question'
    );
    expect(prompts).toHaveLength(2);
  });
  it('rejects a generated paper with the right question count but the wrong marks', async () => {
    const prompts = provider([[true, true]]);
    await expect(generateMock(client, 'student', course, topics, { ...paper, totalMarks: 5 })).rejects.toThrow(
      '5 marks'
    );
    expect(prompts).toHaveLength(2);
  });
  it('does not ask the model to fill an empty paper', async () => {
    provider([]);
    await expect(generateMock(client, 'student', course, topics, { ...paper, selected: [] })).rejects.toThrow(
      'Choose at least'
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});
