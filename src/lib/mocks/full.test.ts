import { describe, expect, it } from 'vitest';
import type { UserSubject } from '@/lib/ai/subjectConfig';
import { AQA_ENGLISH_LANGUAGE_PAPERS, fixedMarkScheme, LINK_FROM, MAX_QUESTIONS, type Topic } from './model';
import { buildFullPaper, buildFullPapers, planFullPaper, resolveFullMock, sameFullPaper, type FullTemplate } from './full';

/** A seeded-looking syllabus: each topic id is its name, with `size` subtopics. */
const syllabus = (names: string[], size = 3): Topic[] =>
  names.map((name) => ({
    id: name,
    name,
    children: Array.from({ length: size }, (_, i) => ({ id: name + '/' + i, name: 'Part ' + i })),
  }));
const course = (subject: string, spec_name: string, exam_type = 'gcse'): UserSubject =>
  ({ id: 'c', subject, exam_board: 'aqa', exam_type, spec_name }) as UserSubject;
const template = (c: UserSubject, topics: Topic[]) => {
  const resolved = resolveFullMock(c, topics);
  if (!('template' in resolved)) throw new Error(resolved.reason);
  return resolved.template;
};

const HISTORY = course('history', 'AQA GCSE History');
const historyTopics = syllabus([
  'Germany, 1890–1945: Democracy and dictatorship',
  'Russia, 1894–1945: Tsardom and communism',
  'America, 1840–1895: Expansion and consolidation',
  'America, 1920–1973: Opportunity and inequality',
  'Conflict and Tension: The First World War, 1894–1918',
  'Conflict and Tension: The Inter-war Years, 1918–1939',
  'Conflict and Tension Between East and West, 1945–1972',
  'Conflict and Tension in Asia, 1950–1975',
  'Britain: Health and the People c1000–present',
  'Britain: Power and the People c1170–present',
  'Britain: Migration, Empires and the People',
  'Norman England, c1066–c1100',
  'Medieval England: The Reign of Edward I, 1272–1307',
]);
const historyChoices = {
  period: ['Germany, 1890–1945: Democracy and dictatorship'],
  'wider-world': ['Conflict and Tension: The First World War, 1894–1918'],
  thematic: ['Britain: Health and the People c1000–present'],
  'british-depth': ['Norman England, c1066–c1100'],
};
const BIOLOGY = course('biology', 'AQA GCSE Biology');
const biologyTopics = syllabus(
  [
    'Cell biology',
    'Organisation',
    'Infection and response',
    'Bioenergetics',
    'Homeostasis and response',
    'Inheritance, variation and evolution',
    'Ecology',
    'Required practical skills',
  ],
  6
);

describe('full mocks', () => {
  it('builds every real paper from the student’s options, with the real marks and time', () => {
    const papers = buildFullPapers(template(HISTORY, historyTopics), historyTopics, historyChoices);
    expect(papers?.map(({ name, totalMarks, minutes }) => ({ name, totalMarks, minutes }))).toEqual([
      { name: 'Paper 1: Understanding the modern world', totalMarks: 84, minutes: 120 },
      { name: 'Paper 2: Shaping the nation', totalMarks: 84, minutes: 120 },
    ]);
    expect(papers?.[0].selected.sort()).toEqual(
      [0, 1, 2].flatMap((i) => [
        'Conflict and Tension: The First World War, 1894–1918/' + i,
        'Germany, 1890–1945: Democracy and dictatorship/' + i,
      ]).sort()
    );
    expect(papers?.[0].choices).toEqual({ period: historyChoices.period, 'wider-world': historyChoices['wider-world'] });
  });

  it('refuses a missing, unknown, doubled or misplaced option', () => {
    const t = template(HISTORY, historyTopics);
    for (const choices of [
      {},
      { ...historyChoices, period: [] },
      { ...historyChoices, period: ['Germany, 1890–1945: Democracy and dictatorship', 'Russia, 1894–1945: Tsardom and communism'] },
      { ...historyChoices, period: ['Norman England, c1066–c1100'] },
      { ...historyChoices, period: ['not a topic'] },
      { ...historyChoices, period: 'Germany, 1890–1945: Democracy and dictatorship' },
    ])
      expect(buildFullPapers(t, historyTopics, choices)).toBeNull();
  });

  it('offers only the options the syllabus has, and refuses a course missing compulsory content', () => {
    const fewer = historyTopics.filter((t) => t.name !== 'Russia, 1894–1945: Tsardom and communism');
    expect(template(HISTORY, fewer).papers[0].blocks[0].chooses[0].options).toHaveLength(3);
    const noEcology = biologyTopics.filter((t) => t.name !== 'Ecology');
    expect(resolveFullMock(BIOLOGY, noEcology)).toMatchObject({ missing: ['Ecology'] });
    // Not every course has a full mock, and those that cannot have one yet say why.
    expect(resolveFullMock(course('physics', 'X', 'cbse-12'), [])).toEqual({
      reason: 'Full mocks are not available for this course.',
    });
    expect('reason' in resolveFullMock(course('psychology', 'AQA A-Level Psychology', 'a-level'), [])).toBe(true);
  });

  it('chooses for the student when the syllabus has exactly as many options as are sat', () => {
    const geography = course('geography', 'AQA GCSE Geography');
    const topics = syllabus([
      'The challenge of natural hazards',
      'Tectonic hazards',
      'Weather hazards',
      'Climate change',
      'The living world',
      'Hot deserts',
      'UK physical landscapes',
      'Coastal landscapes in the UK',
      'River landscapes in the UK',
      'Urban issues and challenges',
      'The changing economic world',
      'Resource management',
      'Water resource management',
      'Fieldwork',
      'Geographical skills',
    ]);
    // One living-world option, two of the three landscapes and one resource: nothing to choose.
    const papers = buildFullPapers(template(geography, topics), topics, {});
    expect(papers?.map((p) => p.totalMarks)).toEqual([88, 88, 76]);
    expect(papers?.[0].choices).toEqual({
      'living-world': ['Hot deserts'],
      landscapes: ['Coastal landscapes in the UK', 'River landscapes in the UK'],
    });
    expect(papers?.[1].choices).toEqual({ resource: ['Water resource management'] });
  });

  it('plans each block with its own marks, drawing on that block’s content', () => {
    const t = template(HISTORY, historyTopics);
    const paper = buildFullPaper(t.papers[0], historyTopics, historyChoices)!;
    const slots = planFullPaper(t.papers[0], historyTopics, paper);
    expect(slots.map((s) => s.marks)).toEqual([4, 4, 8, 4, 8, 12, 4, 12, 8, 20]);
    expect(slots.slice(0, 6).every((s) => s.topic.startsWith('Germany'))).toBe(true);
    expect(slots.slice(6).every((s) => s.topic.startsWith('Conflict and Tension: The First World War'))).toBe(true);
    // Every slot is something the paper selected.
    for (const slot of slots) expect(paper.selected).toContain(slot.id);
  });

  it('spreads an open paper over every subtopic, sampling differently when shuffled', () => {
    const t = template(BIOLOGY, biologyTopics);
    const paper = buildFullPaper(t.papers[0], biologyTopics, {})!;
    const slots = planFullPaper(t.papers[0], biologyTopics, paper);
    // Five topics of six subtopics: one question each, past the old 20-question cap.
    expect(slots).toHaveLength(30);
    expect(new Set(slots.map((s) => s.id)).size).toBe(30);
    expect(slots.reduce((sum, s) => sum + s.marks, 0)).toBe(100);
    expect(new Set(slots.map((s) => s.topic))).toEqual(
      new Set(['Cell biology', 'Organisation', 'Infection and response', 'Bioenergetics', 'Required practical skills'])
    );
    const reversed = planFullPaper(t.papers[0], biologyTopics, paper, (items) => [...items].reverse());
    expect(reversed[0].id).not.toBe(slots[0].id);
    expect(reversed.map((s) => s.marks)).toEqual(slots.map((s) => s.marks));
  });

  it('links every other long question to a second topic, and never a short one', () => {
    const t = template(BIOLOGY, biologyTopics);
    const slots = planFullPaper(t.papers[0], biologyTopics, buildFullPaper(t.papers[0], biologyTopics, {})!);
    const long = slots.filter((s) => s.marks >= LINK_FROM);
    expect(long.length).toBeGreaterThan(1);
    long.forEach((slot, i) => expect(slot.focus.includes('; linked with ')).toBe(i % 2 === 0));
    for (const slot of slots.filter((s) => s.marks < LINK_FROM)) expect(slot.focus).not.toContain('linked with');
    // The second topic is a different topic, and the question keeps its first one as its id.
    for (const slot of long.filter((_, i) => i % 2 === 0)) {
      const [, other] = slot.focus.split('; linked with ');
      expect(other.startsWith(slot.topic)).toBe(false);
      expect(slot.focus.startsWith(slot.topic)).toBe(true);
    }
  });

  it('keeps a sectioned paper’s sections at their real marks', () => {
    const maths = course('mathematics', 'AQA A-Level Mathematics', 'a-level');
    const topics = syllabus([
      'Proof',
      'Algebra and functions',
      'Coordinate geometry',
      'Sequences and series',
      'Trigonometry',
      'Exponentials and logarithms',
      'Differentiation',
      'Integration',
      'Numerical methods',
      'Vectors',
      'Statistics',
      'Mechanics',
    ]);
    const view = template(maths, topics).papers[1];
    const slots = planFullPaper(view, topics, buildFullPaper(view, topics, {})!);
    const marks = (pick: (topic: string) => boolean) =>
      slots.filter((s) => pick(s.topic)).reduce((sum, s) => sum + s.marks, 0);
    expect(marks((topic) => topic === 'Mechanics')).toBe(50);
    expect(marks((topic) => topic !== 'Mechanics')).toBe(50);
    expect(slots.length).toBeLessThanOrEqual(MAX_QUESTIONS);
    // Never under two marks a question on average.
    expect(slots.length).toBeLessThanOrEqual(50);
  });

  it('keeps AQA English Language to its real question formats', () => {
    const english = course('english language', 'AQA GCSE English Language');
    const papers = buildFullPapers(template(english, AQA_ENGLISH_LANGUAGE_PAPERS), AQA_ENGLISH_LANGUAGE_PAPERS, {});
    expect(papers?.map(({ selected, totalMarks, minutes }) => ({ selected, totalMarks, minutes }))).toEqual([
      { selected: ['aqa-1'], totalMarks: 80, minutes: 105 },
      { selected: ['aqa-2'], totalMarks: 80, minutes: 105 },
    ]);
    expect(fixedMarkScheme(english, papers![0].selected)).toEqual([4, 8, 8, 20, 40]);
    expect(fixedMarkScheme(english, papers![1].selected)).toEqual([4, 8, 12, 16, 40]);
  });

  it('notices when a stored paper no longer matches its syllabus', () => {
    const t: FullTemplate = template(BIOLOGY, biologyTopics);
    const stored = buildFullPaper(t.papers[0], biologyTopics, {})!;
    expect(sameFullPaper(stored, buildFullPaper(t.papers[0], biologyTopics, {})!)).toBe(true);
    const changed = biologyTopics.map((topic) =>
      topic.name === 'Cell biology' ? { ...topic, children: topic.children.slice(1) } : topic
    );
    expect(sameFullPaper(stored, buildFullPaper(template(BIOLOGY, changed).papers[0], changed, {})!)).toBe(false);
  });
});
