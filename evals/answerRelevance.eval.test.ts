import { describe, expect, it } from 'vitest';
import fixtures from './fixtures/answer-relevance.json';
import { findIrrelevantAnswers } from '../src/lib/ai/answerRelevance';

/**
 * Accuracy gate for the relevance check, which refuses to mark a whole attempt over one
 * answer. Calls the live model, so it is skipped unless RUN_EVALS=1. Run it before
 * changing the prompt or AI_RELEVANCE_MODEL:
 *
 *   RUN_EVALS=1 bun --env-file=.env.local run test evals/answerRelevance
 */
const items = fixtures.cases.flatMap(({ question, modelAnswer, attempts, irrelevant }) => [
  ...attempts.map((answer) => ({ question, modelAnswer, answer, irrelevant: false })),
  ...irrelevant.map((answer) => ({ question, modelAnswer, answer, irrelevant: true })),
]);
// Interleaved, so a group mixes questions and verdicts as a real attempt does.
const mixed = items.map((_, i) => items[(i * 17) % items.length]);

describe.skipIf(process.env.RUN_EVALS !== '1')('answer relevance accuracy', () => {
  it('lets every genuine attempt through and catches the unrelated answers', { timeout: 60_000 }, async () => {
    const started = Date.now();
    const flagged = new Set(await findIrrelevantAnswers(mixed, mixed.map((item) => item.answer)));
    const refused = mixed.filter((item, i) => !item.irrelevant && flagged.has(i)).map((item) => item.answer);
    const missed = mixed.filter((item, i) => item.irrelevant && !flagged.has(i)).map((item) => item.answer);
    console.log(JSON.stringify({ ms: Date.now() - started, refused, missed }));
    // Refusing a wrong but genuine answer blocks a student who did the work.
    expect(refused).toEqual([]);
    expect(missed.length / mixed.filter((item) => item.irrelevant).length).toBeLessThanOrEqual(0.15);
  });
});
