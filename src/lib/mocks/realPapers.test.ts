import { describe, expect, it } from 'vitest';
import { getSavedSpecEntry, getSavedSpecName, specifications, type UserSubject } from '@/lib/ai/subjectConfig';
import { getMajorTopicsForSubject, isEnglishLiteratureSubject } from '@/lib/ai/majorTopics';
import { AQA_ENGLISH_LANGUAGE_PAPERS, fixedMarkScheme, MAX_QUESTIONS } from './model';
import { choicesOf, fullMockStatus, NOT_SAT, REAL_PAPERS } from './realPapers';
import { hasSetText } from '@/lib/setTexts';
import { ANTHOLOGIES } from '@/lib/setTexts/anthologies';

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

/** Every course again at its Foundation tier, where it has one: a language's Foundation papers are its own. */
const foundation = courses.flatMap((course) =>
  getSavedSpecEntry(course)?.tiers?.includes('Foundation') ? [{ ...course, spec_tier: 'Foundation' } as UserSubject] : []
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
    for (const course of [...courses, ...foundation]) {
      const status = fullMockStatus(course);
      if (!status?.available) continue;
      const name = course.spec_name ?? '';
      const entry = getSavedSpecEntry(course);
      // A paper no mock can sit (a language's Speaking) still counts among the course's papers.
      expect(status.papers.length + (NOT_SAT[name]?.length ?? 0), name).toBe(entry?.papers);
      expect(Math.max(...status.papers.map((p) => p.marks)), name).toBe(entry?.paperMarks);
      const keys = new Set<string>();
      for (const paper of status.papers) {
        const label = name + ' ' + paper.name;
        expect(paper.minutes, label).toBeGreaterThanOrEqual(30);
        expect(paper.minutes, label).toBeLessThanOrEqual(180);
        expect(paper.blocks.reduce((sum, b) => sum + b.marks, 0), label).toBe(paper.marks);
        // Fixed questions plus at least one for every open block fit a mock's MAX_QUESTIONS.
        const fixed = paper.blocks.reduce((sum, b) => sum + (b.questions?.length ?? 0), 0);
        expect(fixed + paper.blocks.filter((b) => !b.questions).length, label).toBeLessThanOrEqual(MAX_QUESTIONS);
        for (const block of paper.blocks) {
          expect(block.topics?.length || choicesOf(block).length, label).toBeTruthy();
          if (block.questions) {
            expect(block.questions.reduce((a, b) => a + b, 0), label).toBe(block.marks);
            // The generator's and the marker's MAX_MARK_VALUE.
            for (const marks of block.questions) expect(marks, label).toBeLessThanOrEqual(50);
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
    for (const course of [...courses, ...foundation]) {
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

  it('sets every English paper as the real one: a task for each question, and its texts', () => {
    const english = Object.keys(REAL_PAPERS).filter((name) => name.includes('English'));
    expect(english).toHaveLength(9);
    for (const name of english)
      for (const paper of REAL_PAPERS[name])
        for (const block of paper.blocks) {
          const label = `${name} ${paper.name} ${block.label ?? ''}`;
          expect(block.tasks?.length, label).toBe(block.questions?.length);
          for (const task of block.tasks ?? []) {
            expect(task.ask.length, label).toBeGreaterThan(40);
            if (task.choice) expect(task.choice, label).toBeGreaterThanOrEqual(2);
          }
          const names = [...(block.topics ?? []), ...choicesOf(block).flatMap((c) => c.options)];
          for (const given of block.given ?? []) {
            if (given.kind === 'anthology-poem')
              // The student's cluster always has its poem list.
              expect(names.filter((n) => ANTHOLOGIES[name]?.[n]).length, label).toBe(
                choicesOf(block).flatMap((c) => c.options).length || 1
              );
            if (given.kind === 'unseen') expect(given.brief.length, label).toBeGreaterThan(60);
          }
          // The first block of a paper is not set on an earlier one.
          if (block === paper.blocks[0]) expect(block.follows, label).toBeFalsy();
        }
  });

  it('prints an extract from every public-domain set text, and names only the ones in copyright', () => {
    const named = new Set<string>();
    for (const [name, papers] of Object.entries(REAL_PAPERS))
      for (const paper of papers)
        for (const block of paper.blocks)
          if (block.given?.some((g) => g.kind === 'extract'))
            for (const text of choicesOf(block).flatMap((c) => c.options)) if (!hasSetText(text)) named.add(`${name}: ${text}`);
    expect([...named].sort()).toEqual([
      'OCR GCSE English Literature: An Inspector Calls',
      'OCR GCSE English Literature: Animal Farm',
      'OCR GCSE English Literature: Anita and Me',
      'OCR GCSE English Literature: DNA',
      'OCR GCSE English Literature: Leave Taking',
      'OCR GCSE English Literature: Never Let Me Go',
    ]);
  });

  it('keeps AQA GCSE English Language’s custom papers to its real question marks', () => {
    const course = courses.find((c) => c.spec_name === 'AQA GCSE English Language')!;
    const real = REAL_PAPERS['AQA GCSE English Language'].map((p) => p.blocks.flatMap((b) => b.questions ?? []));
    expect(AQA_ENGLISH_LANGUAGE_PAPERS.map((t) => fixedMarkScheme(course, [t.id]))).toEqual(real);
  });
});
