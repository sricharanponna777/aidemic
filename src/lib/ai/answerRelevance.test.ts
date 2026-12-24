import { afterEach, expect, it, vi } from 'vitest';
import { findIrrelevantAnswers } from './answerRelevance';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const reply = (content: string) => vi.fn(async () => Response.json({ choices: [{ message: { content } }] }));
const open = { questionType: 'open', question: 'Explain osmosis.' };
const mcq = { questionType: 'mcq', question: 'Pick one.' };

it('maps verdicts back onto the written questions and sends no other type', async () => {
  const fetch = reply('{"verdicts":[{"item":1,"attempt":true},{"item":2,"attempt":false},{"item":9,"attempt":false}]}');
  vi.stubGlobal('fetch', fetch);
  expect(await findIrrelevantAnswers([mcq, open, mcq, open], ['A', 'Water moves', 'B', 'cheese'])).toEqual([3]);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('asks nothing when no question is written', async () => {
  const fetch = reply('');
  vi.stubGlobal('fetch', fetch);
  expect(await findIrrelevantAnswers([mcq], ['A'])).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
});

it('lets the answers through when the check fails or cannot be read', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  for (const fetch of [reply('not json'), reply('{}'), vi.fn(async () => new Response('no', { status: 500 })), vi.fn(async () => { throw new Error('down'); })]) {
    vi.stubGlobal('fetch', fetch);
    expect(await findIrrelevantAnswers([open], ['cheese'])).toEqual([]);
  }
});
