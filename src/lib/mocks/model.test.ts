import { describe, it, expect } from 'vitest';
import {
  newPaper,
  allocate,
  changeSelection,
  leaves,
  moveSelections,
  parsePapers,
  fixedMarkScheme,
  questionMarks,
  MAX_TOTAL,
} from './model';
import { transition, studentView, retainRuns, type StoredMock, type Run } from './server';

const topics = [
  {
    id: 'field',
    name: 'Fieldwork',
    children: [
      { id: 'methods', name: 'Methods' },
      { id: 'data', name: 'Data analysis' },
      { id: 'risks', name: 'Risk assessment' },
    ],
  },
  { id: 'urban', name: 'Urban issues', children: [] },
];
const two = { ...newPaper(2), selected: ['urban', 'methods'], minutes: 60, totalMarks: 12 };
const three = { ...newPaper(3), selected: ['methods', 'data'] };
const course = { subject: 'geography', id: 'geo', exam_board: 'aqa', exam_type: 'gcse' } as const;
function run(): Run {
  return {
    course,
    state: 'ready',
    id: 'run',
    attemptId: 'internal',
    seconds: 0,
    deadline: 0,
    source: 'unseen passage',
    answers: [''],
    questions: [
      {
        curriculumId: 'urban',
        questionType: 'mcq',
        question: 'Which city?',
        marks: 1,
        correctOption: 'B',
        modelAnswer: 'secret',
        markScheme: ['secret'],
        skillsAssessed: [],
        isCalculation: false,
        sourceTitle: '',
        sourceUrl: '',
        options: ['X', 'Y', 'Z'],
        commandWord: 'identify',
      },
    ],
  };
}
function mock(r: Run): StoredMock {
  return {
    id: 'mock',
    title: 'Jan',
    student_subject_id: 'geo',
    version: 1,
    papers: [two, three],
    runs: { [two.id]: r },
  };
}

describe('custom syllabuses', () => {
  it('keeps a partial topic disjoint from unselected siblings', () => {
    const all = leaves(topics[0]).map((c) => c.id);
    const chosen = changeSelection(all, ['risks'], false);
    expect(chosen).toEqual(three.selected);
    expect(allocate(topics, { ...two, selected: [...chosen, 'urban'] }).map((s) => s.id)).toEqual([
      'methods',
      'urban',
      'data',
    ]);
    expect(allocate(topics, { ...two, selected: ['data'], totalMarks: 8 }).map((s) => s.id)).toEqual([
      'data',
      'data',
    ]);
  });
  it('uses every requested mark and stays within the generator and marker limits', () => {
    for (let total = 1; total <= MAX_TOTAL; total++) {
      for (const size of [1, 9, 30]) {
        const plan = questionMarks(total, size);
        if (
          plan.length > 20 ||
          plan.some((n) => n < 1 || n > 40 || !Number.isInteger(n)) ||
          plan.reduce((sum, n) => sum + n, 0) !== total
        )
          throw new Error('Invalid distribution for ' + total);
      }
    }
    expect(questionMarks(3, 12)).toEqual([1, 1, 1]);
    expect(questionMarks(10, 0)).toEqual([]);
    expect(questionMarks(0, 2)).toEqual([]);
    expect(new Set(questionMarks(80, 4)).size).toBeGreaterThan(1);
  });
  it('merges a short third paper without losing settings or duplicating shared choices', () => {
    const out = moveSelections([two, three], three.id, two.id, three.selected, true);
    expect(out).toEqual([{ ...two, selected: ['urban', 'methods', 'data'] }]);
    expect(three.selected).toEqual(['methods', 'data']);
  });
  it('can move a subset and leave the source and overlap in place', () => {
    expect(moveSelections([two, three], three.id, two.id, ['data'], false)).toEqual([
      { ...two, selected: ['urban', 'methods', 'data'] },
      { ...three, selected: ['methods'] },
    ]);
  });
  it('rejects forged choices, duplicate paper ids and invalid limits while permitting empty drafts', () => {
    expect(parsePapers([two, three], topics)).toEqual([two, three]);
    expect(parsePapers([two, two], topics)).toBeNull();
    expect(parsePapers([{ ...two, selected: [] }], topics)).toBeTruthy();
    for (const patch of [
      { totalMarks: MAX_TOTAL + 1 },
      { totalMarks: 0 },
      { totalMarks: 1.5 },
      { totalMarks: '30' },
      { minutes: 20 },
      { selected: ['foreign'] },
      { selected: ['field'] },
      { name: ' ' },
    ])
      expect(parsePapers([{ ...two, ...patch }], topics)).toBeNull();
  });
  it('constrains fixed formats only for the correct course', () => {
    const english = { ...course, subject: 'english language' } as const;
    expect(newPaper(1, english).totalMarks).toBe(80);
    expect(fixedMarkScheme(english, ['aqa-1'])).toEqual([1, 1, 1, 1, 8, 8, 20, 40]);
    expect(fixedMarkScheme(english, ['aqa-2'])).toEqual([4, 8, 12, 16, 40]);
    expect(fixedMarkScheme(english, ['aqa-1', 'aqa-2'])).toEqual([]);
    expect(fixedMarkScheme(course, ['methods'])).toBeNull();
    expect(parsePapers([newPaper(1)], topics, english)).toBeNull();
  });
});
describe('timed attempts', () => {
  it('keeps questions hidden until start and keys private throughout', () => {
    const r = run();
    const m = mock(r);
    expect(studentView(m).runs[two.id]).toMatchObject({ marks: 1, questions: [], source: '' });
    transition(r, two, 'start', null, 100);
    const visible = studentView(m).runs[two.id];
    expect(visible.questions[0].options).toEqual(['X', 'Y', 'Z']);
    expect(JSON.stringify(visible)).not.toMatch(/secret|correctOption|internal|markScheme/);
    expect(() => transition(r, two, 'start', null, 500)).toThrow();
    expect(r.deadline).toBe(3600100);
  });
  it('locks the saved response at expiry and ignores late edits', () => {
    const r = run();
    transition(r, two, 'start', null, 0);
    transition(r, two, 'answers', ['A'], r.deadline - 1);
    transition(r, two, 'submit', ['B'], r.deadline);
    expect(r).toMatchObject({ answers: ['A'], state: 'locked', seconds: 3600 });
    expect(() => transition(r, two, 'submit', ['B'], r.deadline + 1)).toThrow();
  });
  it('accepts early submission and closes blank expiry without creating a scored attempt', () => {
    const r = run();
    transition(r, two, 'start', null, 0);
    transition(r, two, 'submit', ['B'], 10000);
    expect(r).toMatchObject({ state: 'locked', seconds: 10, answers: ['B'] });
    const blank = run();
    transition(blank, two, 'start', null, 0);
    transition(blank, two, 'submit', ['A'], blank.deadline + 1);
    expect(blank.state).toBe('unanswered');
  });
  it('invalidates only changed previews and prevents editing a live sitting', () => {
    const r = run();
    const m = mock(r);
    expect(retainRuns(m, [two])).toEqual(m.runs);
    expect(retainRuns(m, [{ ...two, totalMarks: 5 }])).toEqual({});
    transition(r, two, 'start', null, 0);
    expect(() => retainRuns(m, [three])).toThrow();
  });
});
