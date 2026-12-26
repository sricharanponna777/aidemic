import { describe, expect, it } from 'vitest';
import { objectiveMix, planLabel, planObjectives, share, spreadObjectives } from './objectives';
import { REAL_PAPERS } from '@/lib/mocks/realPapers';
import { spreadMarks } from '@/lib/mocks/model';

const total = (plan: number[][]) => plan[0].map((_, i) => plan.reduce((sum, split) => sum + split[i], 0));

describe('assessment objective balance', () => {
  it('has a weighting, with a definition for each objective, for every course it should', () => {
    const none = Object.keys(REAL_PAPERS).filter((name) => !objectiveMix({ name }));
    expect(none.filter((name) => !/English|History|French|German|Spanish/.test(name))).toEqual([]);
    expect(objectiveMix({ name: 'AQA GCSE History' })).toBeNull();
    expect(objectiveMix({ name: 'JEE Main Physics' })).toBeNull();
    for (const name of Object.keys(REAL_PAPERS))
      for (const paper of [undefined, 'Paper 1', 'Paper 2', 'Paper 3', 'Paper 4']) {
        const mix = objectiveMix({ name, paper });
        if (mix) expect([name, mix.weights.length]).toEqual([name, mix.definitions.length]);
      }
  });

  it('reads the tier and the paper', () => {
    expect(objectiveMix({ name: 'AQA GCSE Mathematics', tier: 'Foundation' })?.weights).toEqual([50, 25, 25]);
    expect(objectiveMix({ name: 'AQA GCSE Mathematics', tier: 'Higher' })?.weights).toEqual([40, 30, 30]);
    // Edexcel sets no problem-solving on its Principles paper and no recall on its programming one.
    expect(objectiveMix({ name: 'Edexcel GCSE Computer Science', paper: 'Paper 1' })?.weights).toEqual([30, 20, 0]);
    expect(objectiveMix({ name: 'Edexcel GCSE Computer Science', paper: 'Paper 2' })?.weights).toEqual([0, 20, 30]);
  });

  it('shares a paper’s marks exactly, each question keeping its own', () => {
    for (const weights of [[40, 40, 20], [15, 25, 35, 25], [21, 23, 29, 27], [0, 20, 30]])
      for (const [marks, count] of [[10, 3], [30, 8], [40, 10], [100, 32], [120, 60]]) {
        const slots = spreadMarks(marks, count);
        const plan = planObjectives(slots, weights);
        expect(plan.map((split) => split.reduce((a, b) => a + b, 0))).toEqual(slots);
        expect(total(plan)).toEqual(share(marks, weights));
      }
  });

  it('tests every objective in a long answer, and leaves short questions the lower ones', () => {
    const [essay, short] = planObjectives([25, 2, 2, 4, 8, 15], [21, 23, 29, 27]);
    expect(essay.every((n) => n > 0)).toBe(true);
    expect(short.slice(2)).toEqual([0, 0]);
    expect(planLabel([0, 3, 3])).toBe('AO2 ×3, AO3 ×3');
    expect(planLabel([0, 2, 0])).toBe('AO2');
  });

  it('keeps any part of a long practice set near the weighting', () => {
    const set = spreadObjectives(20, [40, 40, 20]);
    expect([0, 1, 2].map((ao) => set.filter((x) => x === ao).length)).toEqual([8, 8, 4]);
    for (let at = 0; at < 20; at += 5) expect(new Set(set.slice(at, at + 5)).size).toBe(3);
  });
});
