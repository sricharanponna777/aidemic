import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { getMajorTopicsForQualification, getMajorTopicsForSubject } from '@/lib/ai/majorTopics';
import { specifications, type UserSubject } from '@/lib/ai/subjectConfig';
import { BOARD_TOPICS, LATER_BOARD_TOPICS } from './boardTopics';
import { ADDED_TOPICS } from './addedTopics';

const entries = Object.entries(specifications).flatMap(([board, byType]) =>
  Object.entries(byType).flatMap(([type, bySubject]) =>
    Object.entries(bySubject).flatMap(([subject, list]) => list.map((entry) => ({ board, type, subject, entry })))
  )
);

describe('board topics', () => {
  it('names only Edexcel and OCR courses the registry offers, with unique topics', () => {
    for (const [spec, topics] of [...Object.entries(BOARD_TOPICS), ...Object.entries(LATER_BOARD_TOPICS)]) {
      expect(spec, spec).toMatch(/^(Edexcel|OCR) /);
      expect(entries.some((e) => e.entry.name === spec), spec).toBe(true);
      expect(new Set(topics).size, spec).toBe(topics.length);
      expect(topics.length, spec).toBeGreaterThanOrEqual(3);
    }
  });

  it('replaces the AQA-shaped list for validation, rather than joining it', () => {
    const course = {
      id: 'x',
      subject: 'biology',
      exam_board: 'edexcel',
      exam_type: 'gcse',
      spec_name: 'Edexcel GCSE Biology',
      spec_tier: 'Higher',
    } as UserSubject;
    expect(getMajorTopicsForSubject(course)).toEqual(BOARD_TOPICS['Edexcel GCSE Biology']);
    // AQA's own course keeps AQA's list.
    expect(getMajorTopicsForSubject({ ...course, exam_board: 'aqa', spec_name: 'AQA GCSE Biology' })).toContain(
      'Cell biology'
    );
    const validated = getMajorTopicsForQualification({
      subject: 'biology',
      examBoard: 'edexcel',
      examType: 'gcse',
      specification: 'Edexcel GCSE Biology - Higher',
    });
    expect(validated).toContain('Cells and control');
    expect(validated).not.toContain('Cell biology');
  });

  it('has generated subtopics for every course and tier, so both migrations can be regenerated without the model', () => {
    const cache = JSON.parse(
      readFileSync(join(process.cwd(), 'scripts/data/uk-board-subtopics.json'), 'utf8')
    ) as Record<string, Record<string, string[]>>;
    // What scripts/generate-uk-board-curriculum.ts seeds: both board lists, the History
    // courses re-seeded from their options, and the added option topics.
    const history = [
      'OCR GCSE History A (Explaining the Modern World)',
      'OCR GCSE History B (Schools History Project)',
      'Edexcel A-Level History',
      'OCR A-Level History',
    ].map((spec) => [spec, entries.find((e) => e.entry.name === spec)!.entry.options ?? []] as const);
    for (const [spec, topics] of [
      ...Object.entries(BOARD_TOPICS),
      ...Object.entries(LATER_BOARD_TOPICS),
      ...history,
      ...Object.entries(ADDED_TOPICS),
    ]) {
      const entry = entries.find((e) => e.entry.name === spec)!.entry;
      for (const tier of entry.tiers?.length ? entry.tiers : ['-']) {
        const key = `${spec} :: ${tier}`;
        for (const topic of topics) {
          expect(cache[key]?.[topic]?.length ?? 0, `${key}: ${topic}`).toBeGreaterThanOrEqual(3);
          expect(cache[key][topic].length, `${key}: ${topic}`).toBeLessThanOrEqual(6);
        }
      }
    }
  });
});
