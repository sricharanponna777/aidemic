import { describe, expect, it } from 'vitest';
import { getSavedSpecEntry, getSavedSpecName, specifications, type UserSubject } from '@/lib/ai/subjectConfig';
import { getMajorTopicsForSubject, isEnglishLiteratureSubject } from '@/lib/ai/majorTopics';
import { AQA_ENGLISH_LANGUAGE_PAPERS, fixedMarkScheme, MAX_QUESTIONS } from './model';
import { choicesOf, fullMockStatus, REAL_PAPERS } from './realPapers';

/**
 * Every GCSE and A-Level course the app offers, as a student would hold it. The legacy
 * `english` subject key is skipped: the seeded subjects are English Language and English
 * Literature, and its entries repeat theirs.
 */
const courses: UserSubject[] = Object.entries(specifications).flatMap(([board, byType]) =>
  Object.entries(byType)
    .filter(([type]) => type === 'gcse' || type === 'a-level')
    .flatMap(([type, bySubject]) =>
      Object.entries(bySubject)
        .filter(([subject]) => subject !== 'english')
        .flatMap(([subject, entries]) =>
          entries.map(
            (entry) =>
              ({
                id: entry.name,
                subject,
                exam_board: board,
                exam_type: type,
                spec_name: entry.name,
                spec_tier: entry.tiers?.at(-1) ?? null,
              }) as UserSubject
          )
        )
    )
);

/** The names a course's seeded syllabus has: what the topics seed (and mocks' courseTopics) were built from. */
function seededNames(course: UserSubject) {
  if (fixedMarkScheme(course, []) !== null) return AQA_ENGLISH_LANGUAGE_PAPERS.map((t) => t.name);
  if (isEnglishLiteratureSubject(course, getSavedSpecName(course))) return getSavedSpecEntry(course)?.options ?? [];
  return getMajorTopicsForSubject(course);
}

describe('real papers', () => {
  it('covers every UK course, as a full mock or with a reason it cannot have one yet', () => {
    expect(courses.length).toBeGreaterThan(90);
    for (const course of courses) expect(fullMockStatus(course), course.spec_name ?? '').not.toBeNull();
    // A course outside the UK table has no full mock at all.
    expect(fullMockStatus({ id: 'x', subject: 'physics', exam_board: 'cbse', exam_type: 'cbse-12' })).toBeNull();
  });

  it('matches the registry and adds up', () => {
    for (const course of courses) {
      const status = fullMockStatus(course);
      if (!status?.available) continue;
      const name = course.spec_name ?? '';
      const entry = getSavedSpecEntry(course);
      expect(status.papers.length, name).toBe(entry?.papers);
      expect(Math.max(...status.papers.map((p) => p.marks)), name).toBe(entry?.paperMarks);
      const keys = new Set<string>();
      for (const paper of status.papers) {
        const label = name + ' ' + paper.name;
        expect(paper.minutes, label).toBeGreaterThanOrEqual(30);
        expect(paper.minutes, label).toBeLessThanOrEqual(180);
        expect(paper.blocks.reduce((sum, b) => sum + b.marks, 0), label).toBe(paper.marks);
        // Fixed questions plus at least one for every open block fit the generator's 20.
        const fixed = paper.blocks.reduce((sum, b) => sum + (b.questions?.length ?? 0), 0);
        expect(fixed + paper.blocks.filter((b) => !b.questions).length, label).toBeLessThanOrEqual(MAX_QUESTIONS);
        for (const block of paper.blocks) {
          expect(block.topics?.length || choicesOf(block).length, label).toBeTruthy();
          if (block.questions) {
            expect(block.questions.reduce((a, b) => a + b, 0), label).toBe(block.marks);
            // The generator's MAX_MARK_VALUE.
            for (const marks of block.questions) expect(marks, label).toBeLessThanOrEqual(40);
          }
          for (const choice of choicesOf(block)) {
            expect(keys.has(choice.key), label + ' ' + choice.key).toBe(false);
            keys.add(choice.key);
            expect(choice.count, label).toBeGreaterThanOrEqual(1);
            expect(choice.options.length, label).toBeGreaterThanOrEqual(choice.count);
          }
        }
      }
    }
  });

  it('names only topics the seeded syllabus has', () => {
    for (const course of courses) {
      const status = fullMockStatus(course);
      if (!status?.available) continue;
      const seeded = new Set(seededNames(course));
      for (const paper of status.papers)
        for (const block of paper.blocks)
          for (const name of [...(block.topics ?? []), ...choicesOf(block).flatMap((c) => c.options)])
            expect(seeded.has(name), `${course.spec_name} ${paper.name}: ${name}`).toBe(true);
    }
  });

  it('names no course the registry does not offer', () => {
    const offered = new Set(courses.map((c) => c.spec_name));
    for (const name of Object.keys(REAL_PAPERS)) expect(offered.has(name), name).toBe(true);
  });
});
