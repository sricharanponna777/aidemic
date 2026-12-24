import { describe, it, expect } from 'vitest';
import {
  newPaper,
  allocate,
  changeSelection,
  leaves,
  parsePapers,
  fixedMarkScheme,
  questionMarks,
  maxTotalMarks,
  MAX_TOTAL,
  MAX_QUESTIONS,
  LINK_FROM,
  timeAllowed,
  shortTime,
  durations,
  outOfOrder,
  sittable,
  scheduleDate,
  datesProblem,
  AQA_ENGLISH_LANGUAGE_PAPERS,
  type RunView,
} from './model';
import { transition, studentView, type StoredMock, type Run } from './server';
import { specifications } from '@/lib/ai/subjectConfig';

/** Every GCSE and A-Level specification the app offers. */
const ukSpecs = Object.values(specifications).flatMap((byType) =>
  Object.entries(byType)
    .filter(([type]) => type === 'gcse' || type === 'a-level')
    .flatMap(([, bySubject]) => Object.values(bySubject).flat())
);
/** The highest limit any course has: 1.5 × the largest real paper across them all. */
const LARGEST_LIMIT = Math.max(...ukSpecs.map((spec) => Math.floor((spec.paperMarks ?? 0) * 1.5)));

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
    expect(LARGEST_LIMIT).toBe(210); // OCR A-Level Computer Science: 140-mark papers
    for (let total = 1; total <= LARGEST_LIMIT; total++) {
      for (const size of [1, 9, 30]) {
        const plan = questionMarks(total, size);
        if (
          plan.length > MAX_QUESTIONS ||
          // Never under two marks a question on average.
          plan.length > Math.max(1, Math.floor(total / 2)) ||
          plan.some((n) => n < 1 || n > 40 || !Number.isInteger(n)) ||
          plan.reduce((sum, n) => sum + n, 0) !== total
        )
          throw new Error('Invalid distribution for ' + total);
      }
    }
    expect(questionMarks(3, 12)).toEqual([3]);
    // More selections than the old 20-question cap each get a question of their own.
    expect(questionMarks(120, 45)).toHaveLength(45);
    expect(questionMarks(210, 80)).toHaveLength(MAX_QUESTIONS);
    expect(questionMarks(10, 0)).toEqual([]);
    expect(questionMarks(0, 2)).toEqual([]);
    expect(new Set(questionMarks(80, 4)).size).toBeGreaterThan(1);
  });
  it('links every other long question to a second topic, and leaves a fixed format alone', () => {
    const slots = allocate(topics, { ...two, totalMarks: 40, selected: ['methods', 'data', 'urban'] });
    const long = slots.filter((s) => s.marks >= LINK_FROM);
    expect(long.length).toBeGreaterThan(1);
    long.forEach((slot, i) => expect(slot.focus.includes('; linked with ')).toBe(i % 2 === 0));
    // The second topic is a different topic, where the paper has one.
    expect(long[0].focus.split('; linked with ')[1].startsWith(long[0].topic)).toBe(false);
    expect(slots.filter((s) => s.marks < LINK_FROM).some((s) => s.focus.includes('linked'))).toBe(false);
    const english = { ...course, subject: 'english language' } as const;
    const fixed = allocate(AQA_ENGLISH_LANGUAGE_PAPERS, { ...newPaper(1, english), selected: ['aqa-1'] }, fixedMarkScheme(english, ['aqa-1']));
    expect(fixed.some((s) => s.focus.includes('linked'))).toBe(false);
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
      { minutes: 34 },
      { minutes: 136 },
      { minutes: 50.5 },
      { selected: ['foreign'] },
      { selected: ['field'] },
      { name: ' ' },
      { date: '2027-02-30' },
    ])
      expect(parsePapers([{ ...two, ...patch }], topics)).toBeNull();
  });
  it('keeps a paper\'s date and leaves an undated paper without one', () => {
    expect(parsePapers([{ ...two, date: '2027-01-15' }], topics)?.[0].date).toBe('2027-01-15');
    expect(parsePapers([{ ...two, date: '' }], topics)?.[0]).not.toHaveProperty('date');
  });
  it('creates a mock only from papers that can be generated, since it cannot be edited later', () => {
    expect(sittable(topics, two, course)).toBe(true);
    expect(sittable(topics, { ...two, selected: [] }, course)).toBe(false);
    const english = { ...course, subject: 'english language' } as const;
    const paper = newPaper(1, english);
    expect(sittable(AQA_ENGLISH_LANGUAGE_PAPERS, { ...paper, selected: ['aqa-1'] }, english)).toBe(true);
    // Both English papers at once has no fixed format to generate.
    expect(sittable(AQA_ENGLISH_LANGUAGE_PAPERS, { ...paper, selected: ['aqa-1', 'aqa-2'] }, english)).toBe(false);
  });
  it('limits a paper to one and a half times the course’s largest real paper', () => {
    const maths = { ...course, subject: 'mathematics' } as const; // AQA GCSE: 80-mark papers
    const biology = { ...course, subject: 'biology' } as const; // AQA GCSE: 100-mark papers
    const computing = { id: 'cs', subject: 'computer science', exam_board: 'ocr', exam_type: 'a-level' } as const;
    const cbse = { id: 'cbse', subject: 'physics', exam_board: 'cbse', exam_type: 'cbse-12' } as const;
    expect(maxTotalMarks(maths)).toBe(120);
    expect(maxTotalMarks(biology)).toBe(150);
    expect(maxTotalMarks(computing)).toBe(210);
    // No real paper on record (India's courses): the old flat limit.
    expect(maxTotalMarks(cbse)).toBe(MAX_TOTAL);
    expect(parsePapers([{ ...two, totalMarks: 150 }], topics, biology)).toBeTruthy();
    expect(parsePapers([{ ...two, totalMarks: 151 }], topics, biology)).toBeNull();
    expect(parsePapers([{ ...two, totalMarks: 121 }], topics, maths)).toBeNull();
  });
  it('knows the largest real paper of every GCSE and A-Level specification', () => {
    expect(ukSpecs.length).toBeGreaterThan(90);
    for (const spec of ukSpecs) {
      expect(spec.paperMarks, spec.name).toBeGreaterThanOrEqual(40);
      expect(spec.paperMarks, spec.name).toBeLessThanOrEqual(150);
    }
  });
  it('constrains fixed formats only for the correct course', () => {
    const english = { ...course, subject: 'english language' } as const;
    expect(newPaper(1, english).totalMarks).toBe(80);
    expect(fixedMarkScheme(english, ['aqa-1'])).toEqual([4, 8, 8, 20, 40]);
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
  it('refuses to submit a blank or low-effort answer, and leaves a paper that runs out with one unmarked', () => {
    const r = run();
    r.questions = [r.questions[0], { ...r.questions[0], questionType: 'open', question: 'Explain why.' }];
    r.answers = ['', ''];
    transition(r, two, 'start', null, 0);
    expect(() => transition(r, two, 'submit', ['B', ''], 10000)).toThrow(/Question 2 needs a real answer/);
    expect(() => transition(r, two, 'submit', ['', 'Because of the river'], 10000)).toThrow(/Question 1 needs/);
    expect(() => transition(r, two, 'submit', ['B', 'idk'], 10000)).toThrow(/Question 2 needs/);
    expect(r.state).toBe('live');
    transition(r, two, 'answers', ['B', 'idk'], 20000);
    transition(r, two, 'submit', ['B', 'Because of the river'], r.deadline + 1);
    expect(r).toMatchObject({ state: 'unanswered', answers: ['B', 'idk'] });
  });
  it('shows a printed paper without its answer key', () => {
    const m = mock({ ...run(), state: 'printed', printedPaperId: 'sheet' });
    // A printed paper's questions are on the sheet already; its key is not.
    const view = studentView(m).runs[two.id];
    expect(view).toMatchObject({ state: 'printed', printedPaperId: 'sheet' });
    expect(JSON.stringify(view)).not.toMatch(/secret|correctOption|internal|markScheme/);
  });
  it('opens each paper only once the paper before it has a result', () => {
    const one = newPaper(1);
    const papers = [one, two, three];
    const at = (states: Record<string, RunView['state']>) => {
      const runs = Object.fromEntries(Object.entries(states).map(([id, state]) => [id, { state }]));
      return papers.map((p) => outOfOrder({ papers, runs }, p.id));
    };
    expect(at({})).toEqual([null, 'Please finish Paper 1 to unlock this paper.', 'Please finish Paper 2 to unlock this paper.']);
    for (const state of ['ready', 'live', 'locked'] as const)
      expect(at({ [one.id]: state })[1]).toBe('Please finish Paper 1 to unlock this paper.');
    // Printing shows every question, so a sheet on the desk does not count until it is marked.
    expect(at({ [one.id]: 'printed' })[1]).toMatch(/^Upload your answers to Paper 1/);
    expect(at({ [one.id]: 'marked' })).toEqual([null, null, 'Please finish Paper 2 to unlock this paper.']);
    // A paper submitted blank is finished too.
    expect(at({ [one.id]: 'marked', [two.id]: 'unanswered' })).toEqual([null, null, null]);
    // Each paper waits only for the one before it: re-sitting Paper 1 does not relock Paper 3.
    expect(at({ [one.id]: 'ready', [two.id]: 'marked' })[2]).toBeNull();
  });
  it('accepts any whole minute from 35 minutes to 2 hours 15 minutes', () => {
    for (const minutes of [...durations, 50, 134])
      expect(parsePapers([{ ...two, minutes }], topics)?.[0].minutes).toBe(minutes);
    expect([35, 60, 135].map(shortTime)).toEqual(['35 min', '1 hr', '2 hr 15 min']);
  });
  it('states the time allowed the way a paper does', () => {
    expect([45, 60, 90, 105, 135, 150].map(timeAllowed)).toEqual([
      '45 minutes',
      '1 hour',
      '1 hour 30 minutes',
      '1 hour 45 minutes',
      '2 hours 15 minutes',
      '2 hours 30 minutes',
    ]);
  });
});

describe('schedule date', () => {
  it('is optional', () => {
    expect(scheduleDate(undefined)).toBeNull();
    expect(scheduleDate(null)).toBeNull();
    expect(scheduleDate('')).toBeNull();
  });
  it('keeps a real calendar date', () => {
    expect(scheduleDate('2027-01-15')).toBe('2027-01-15');
    expect(scheduleDate('2028-02-29')).toBe('2028-02-29');
  });
  it('refuses anything else', () => {
    for (const raw of ['2027-02-30', '2027-02-29', '2027-13-01', '15/01/2027', '2027-1-5', '0000-01-01', 20270115, {}])
      expect(scheduleDate(raw)).toBeUndefined();
  });
});

describe('paper dates', () => {
  const paper = (name: string, date?: string) => ({ name, date });
  it('lets papers share a day but never go backwards, since they are sat in order', () => {
    expect(datesProblem([paper('Paper 1', '2027-01-15'), paper('Paper 2', '2027-01-15')])).toBe('');
    expect(datesProblem([paper('Paper 1', '2027-01-15'), paper('Paper 2', '2027-01-14')])).toBe(
      'Paper 2 can’t be before Paper 1: papers are sat in order.'
    );
    // An undated paper is skipped, not read as a reset.
    expect(datesProblem([paper('Paper 1', '2027-01-15'), paper('Paper 2'), paper('Paper 3', '2027-01-10')])).toMatch(
      /^Paper 3 can’t be before Paper 1/
    );
  });
  it('needs every date only when asked, and no past date when given today', () => {
    expect(datesProblem([paper('Paper 1')])).toBe('');
    expect(datesProblem([paper('Paper 1')], true)).toBe('Choose a date for Paper 1.');
    expect(datesProblem([paper('', '2027-01-15')], false, '2027-01-16')).toBe(
      'Choose today or a later date for Paper 1.'
    );
    expect(datesProblem([paper('Paper 1', '2027-01-16')], true, '2027-01-16')).toBe('');
  });
});
