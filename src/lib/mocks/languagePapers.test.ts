import { describe, expect, it } from 'vitest';
import type { UserSubject } from '@/lib/ai/subjectConfig';
import { getMajorTopicsForSubject } from '@/lib/ai/majorTopics';
import { LANGUAGE_COURSES } from '@/lib/curriculum/languages';
import { buildFullPaper, planFullPaper, resolveFullMock, type FullTemplate } from './full';
import { segmentSlots } from './generate';
import { EXAM_SERIES, timetabledPapers } from './examDates';
import { fullMockStatus, NOT_SAT } from './realPapers';
import type { Topic } from './model';

const TODAY = '2026-12-23';
const course = (spec: string, tier: 'Foundation' | 'Higher' | null = null): UserSubject => {
  const c = LANGUAGE_COURSES[spec];
  return { id: 'c', subject: c.subject, exam_board: c.board, exam_type: c.level, spec_name: spec, spec_tier: tier } as UserSubject;
};
/** The course's syllabus as the seed writes it, ids standing in for uuids. */
const syllabus = (spec: string): Topic[] =>
  LANGUAGE_COURSES[spec].topics.map((t) => ({
    id: t.name,
    name: t.name,
    children: t.subtopics.map((s) => ({ id: t.name + '/' + s, name: s })),
  }));
const template = (spec: string, tier: 'Foundation' | 'Higher' | null = null): FullTemplate => {
  const resolved = resolveFullMock(course(spec, tier), syllabus(spec), TODAY);
  if (!('template' in resolved)) throw new Error(resolved.reason);
  return resolved.template;
};
const shape = (spec: string, tier: 'Foundation' | 'Higher' | null = null) => {
  const status = fullMockStatus(course(spec, tier));
  return status?.available ? status.papers.map((p) => [p.name, p.title, p.marks, p.minutes]) : null;
};

describe('language papers', () => {
  it('validates the seeded topics as the course’s own', () => {
    for (const spec of Object.keys(LANGUAGE_COURSES))
      expect(getMajorTopicsForSubject(course(spec)), spec).toEqual(LANGUAGE_COURSES[spec].topics.map((t) => t.name));
  });

  it('sits each tier’s own papers, with their real marks and times', () => {
    expect(shape('AQA GCSE French', 'Foundation')).toEqual([
      ['Paper 1', 'Listening', 40, 35],
      ['Paper 3', 'Reading', 50, 45],
      ['Paper 4', 'Writing', 50, 70],
    ]);
    expect(shape('AQA GCSE German', 'Higher')).toEqual([
      ['Paper 1', 'Listening', 50, 45],
      ['Paper 3', 'Reading', 50, 60],
      ['Paper 4', 'Writing', 50, 75],
    ]);
    expect(shape('Edexcel GCSE Spanish', 'Foundation')).toEqual([
      ['Paper 2', 'Listening', 50, 45],
      ['Paper 3', 'Reading', 50, 45],
      ['Paper 4', 'Writing', 50, 75],
    ]);
    expect(shape('Edexcel GCSE Spanish', 'Higher')).toEqual([
      ['Paper 2', 'Listening', 50, 60],
      ['Paper 3', 'Reading', 50, 60],
      ['Paper 4', 'Writing', 50, 80],
    ]);
    expect(shape('AQA A-Level French')).toEqual([
      ['Paper 1', 'Listening, Reading and Writing', 100, 150],
      ['Paper 2', 'Writing', 80, 120],
    ]);
    expect(shape('Edexcel A-Level German')).toEqual([
      ['Paper 1', 'Listening, reading and translation', 80, 120],
      ['Paper 2', 'Written response to works and translation', 120, 160],
    ]);
  });

  it('records its listening, heard as often as the real paper allows, with a dictation at GCSE', () => {
    for (const [spec, c] of Object.entries(LANGUAGE_COURSES))
      for (const tier of c.level === 'gcse' ? (['Foundation', 'Higher'] as const) : [null]) {
        const status = fullMockStatus(course(spec, tier));
        if (!status?.available) throw new Error(spec);
        const [comprehension, dictation] = status.papers[0].blocks;
        const label = `${spec} ${tier ?? ''}`;
        expect(comprehension.listen, label).toEqual(c.level === 'a-level' ? {} : { plays: c.board === 'aqa' ? 2 : 3 });
        if (c.level === 'gcse') {
          expect(dictation.listen?.dictation, label).toBeTruthy();
          expect(dictation.questions, label).toEqual([dictation.marks]);
        }
        // Every section the model writes without a recording is told the real format.
        for (const paper of status.papers)
          for (const block of paper.blocks) if (!block.listen) expect(block.note?.length, `${label} ${block.label}`).toBeGreaterThan(60);
      }
  });

  it('names Speaking as the one paper no mock sits, and dates the rest by their real numbers', () => {
    expect(NOT_SAT['AQA GCSE French']).toEqual([{ name: 'Paper 2', title: 'Speaking' }]);
    expect(NOT_SAT['Edexcel GCSE German']).toEqual([{ name: 'Paper 1', title: 'Speaking' }]);
    expect(NOT_SAT['AQA A-Level Spanish']).toEqual([{ name: 'Paper 3', title: 'Speaking' }]);
    expect(template('AQA GCSE French', 'Higher').notSat).toEqual([{ name: 'Paper 2', title: 'Speaking' }]);
    const numbers = (spec: string) => timetabledPapers(spec, EXAM_SERIES)?.map((p) => p.paperNumber);
    expect(numbers('AQA GCSE French')).toEqual([1, 3, 4]);
    expect(numbers('Edexcel GCSE Spanish')).toEqual([2, 3, 4]);
    expect(numbers('AQA A-Level German')).toEqual([1, 2]);
    // A course with no paper left out keeps its plain numbering.
    expect(numbers('AQA GCSE Biology')).toEqual([1, 2]);
  });

  it('sets two essays on two different works', () => {
    const spec = 'AQA A-Level French';
    const { texts, films } = LANGUAGE_COURSES[spec];
    const view = template(spec).papers[1];
    expect(view.blocks[0].chooses[0].options.map((o) => o.name)).toEqual(texts);
    expect(view.blocks[1].chooses[0].options.map((o) => o.name)).toEqual([...texts, ...films]);
    const topics = syllabus(spec);
    expect(buildFullPaper(view, topics, { 'work-1': [texts[0]], 'work-2': [films[0]] })).not.toBeNull();
    expect(buildFullPaper(view, topics, { 'work-1': [texts[0]], 'work-2': [texts[1]] })).not.toBeNull();
    expect(buildFullPaper(view, topics, { 'work-1': [texts[0]], 'work-2': [texts[0]] })).toBeNull();
  });

  it('writes a listening section apart from the rest of its paper, and other papers as one run', () => {
    const spec = 'AQA GCSE French';
    const topics = syllabus(spec);
    const t = template(spec, 'Higher');
    const listening = planFullPaper(t.papers[0], topics, { choices: {} });
    expect(listening.map((s) => s.marks)).toEqual([4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 10]);
    const runs = segmentSlots(listening);
    expect(runs.map((r) => [r.first, r.slots.length, r.listen])).toEqual([
      [0, 10, { plays: 2 }],
      [10, 1, { dictation: { sentences: 5, minWords: 30, chunked: true } }],
    ]);
    const writing = segmentSlots(planFullPaper(t.papers[2], topics, { choices: {} }));
    expect(writing.map((r) => r.slots.map((s) => s.marks))).toEqual([[10], [15], [25]]);
    expect(writing.every((r) => !r.listen && r.note)).toBe(true);
    // A paper whose blocks carry no format is batched as one run, as before.
    const plain = [1, 2, 3].map((marks) => ({ id: 'x' + marks, topic: 'T', focus: 'T', marks }));
    expect(segmentSlots(plain)).toEqual([{ note: undefined, listen: undefined, slots: plain, first: 0 }]);
  });
});
