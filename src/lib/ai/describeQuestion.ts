import type { QuestionMetadata } from '@/types';
import { cleanText } from '@/lib/ai/text';
import { getExamBoardLabel, isUkQualification } from '@/lib/ai/qualifications';
import { getSubjectLabel, specifications, type UserSubject } from '@/lib/ai/subjectConfig';
import { choicesOf, fullMockStatus, realPaperName, type RealPaper } from '@/lib/mocks/realPapers';
import { DOCUMENT_CODES, findSection } from '@/lib/curriculum/specSections';
import { questionForm, readDifficulty } from '@/lib/questionMetadata';

/**
 * Fills in a generated question's metadata. Whatever the app knows -- course, tier, paper,
 * topic, form, time -- comes from its own tables; the model supplies only what has to be
 * judged from the question (METADATA_FIELDS). Of those, the specification reference is the
 * model's recall of the board's numbering, kept only if the board's document has that section
 * (findSection). Whether it is the section the question tests is still unchecked.
 */

/** The fields the model writes on each question, flat beside its other fields. */
export const METADATA_FIELDS = [
  'topic',
  'specificationReference',
  'assessmentObjective',
  'skill',
  'difficulty',
  'requiredPractical',
] as const;

export const METADATA_SCHEMA = {
  topic: { type: 'string' },
  specificationReference: { type: 'string' },
  assessmentObjective: { type: 'string' },
  skill: { type: 'string' },
  difficulty: { type: 'string', enum: ['Easy', 'Medium', 'Hard'] },
  requiredPractical: { type: 'string' },
};

export const METADATA_RULES = [
  '- topic: the syllabus topic the question tests, named exactly as it was given to you.',
  '- specificationReference: the numbered section of this board\'s specification the question tests, e.g. "4.1.1.5". Use "" when the specification does not number its content or you are not certain of the number. Never guess one.',
  '- assessmentObjective: the one objective most of the marks test, as its code only, e.g. "AO2". Use "" for a course with no assessment objectives.',
  '- skill: the skill tested, in 2-4 words, e.g. "Mathematical calculation", "Data interpretation", "Recall of facts".',
  '- difficulty: "Easy", "Medium" or "Hard" for a student sitting this course at this tier.',
  '- requiredPractical: the name of the required (core) practical the question is based on, e.g. "Microscopy"; "" for every other question.',
];

/** The board's code for a specification ("8461", "1BI0", "J247"), or '' where the app has none. */
export const specificationCode = (name: string) => DOCUMENT_CODES.get(name) ?? '';

export type CourseFacts = Pick<QuestionMetadata, 'examBoard' | 'specification' | 'subject' | 'tier'> & {
  /** The course's name in specifications.json, which its section list is kept under. */
  course: string;
  hasObjectives: boolean;
  /** The course's real papers, empty where the app does not know them. */
  papers: { name: string; minutesPerMark: number; topics: Set<string> }[];
};

const key = (name: string) => name.trim().toLowerCase();

const paperFacts = (real: RealPaper, course: UserSubject) => ({
  name: realPaperName(real, course),
  minutesPerMark: real.minutes / real.marks,
  topics: new Set(
    real.blocks.flatMap((block) => [...(block.topics ?? []), ...choicesOf(block).flatMap((c) => c.options)]).map(key)
  ),
});

/** What is the same for every question of a course. `specification` is buildSpecString's "name - tier - option". */
export function courseFacts(course: {
  subject: string;
  examBoard: string;
  examType: string;
  specification: string;
}): CourseFacts {
  const entries = specifications[course.examBoard]?.[course.examType]?.[course.subject] ?? [];
  const parts = course.specification.split(' - ').map((part) => part.trim());
  const entry = entries.find((e) => e.name === parts[0]) ?? (entries.length === 1 ? entries[0] : undefined);
  const tier = entry?.tiers?.find((t) => parts.includes(t)) ?? '';
  const name = entry?.name ?? parts[0];
  const saved = {
    id: '',
    subject: course.subject,
    exam_board: course.examBoard,
    exam_type: course.examType,
    spec_name: name,
    spec_tier: tier,
  } as UserSubject;
  const status = fullMockStatus(saved);
  return {
    examBoard: getExamBoardLabel(course.examBoard),
    specification: specificationCode(name) || name,
    subject: getSubjectLabel(course.subject),
    tier,
    course: name,
    hasObjectives: isUkQualification(course.examType) || course.examType === 'ib-dp',
    papers: status?.available ? status.papers.map((real) => paperFacts(real, saved)) : [],
  };
}

const NONE = /^(none|n\/?a|not applicable|null|-)?\.?$/i;
const text = (value: unknown, max: number) => {
  const cleaned = cleanText(value, max);
  return NONE.test(cleaned) ? '' : cleaned;
};

const objective = (value: unknown) => /\bAO\s?(\d(?:\.\d)?[a-z]?)\b/i.exec(cleanText(value, 200))?.[1];

const reference = (value: unknown, course: string) => {
  const cleaned = text(value, 60).replace(/^(specification|spec|section|reference|ref)\b[.:\s]*/i, '');
  if (!/^(?=.*\d)[A-Za-z0-9][A-Za-z0-9.()-]{0,19}$/.test(cleaned)) return '';
  return findSection(course, cleaned) ?? cleaned;
};

/** One question's metadata, from the course, what the caller knows, and the model's own fields. */
export function describeQuestion(
  course: CourseFacts,
  question: { questionType: string; marks: number; isCalculation?: boolean; listening?: boolean; skillsAssessed?: string[] },
  raw: unknown,
  known: {
    /** The question's topic, when the caller set it. */
    topic?: string;
    /** The topics it could be on, when the model chose: a name outside them is not kept. */
    topics?: string[];
    /** The paper it was written for, when there is one; otherwise the papers its topic is on. */
    paper?: string;
  } = {}
): QuestionMetadata {
  const said = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const saidTopic = text(said.topic, 200);
  const topic =
    known.topic ||
    (known.topics?.length ? (known.topics.find((name) => key(name) === key(saidTopic)) ?? '') : saidTopic);
  const papers = known.paper
    ? course.papers.filter((p) => p.name === known.paper)
    : course.papers.filter((p) => p.topics.has(key(topic)));
  // A course's papers run at nearly one pace, so an unplaced question takes their average.
  const timed = papers.length ? papers : course.papers;
  const pace = timed.length ? timed.reduce((sum, p) => sum + p.minutesPerMark, 0) / timed.length : 1;
  const ao = course.hasObjectives ? (objective(said.assessmentObjective) ?? objective(question.skillsAssessed?.join(' '))) : '';
  return {
    examBoard: course.examBoard,
    specification: course.specification,
    subject: course.subject,
    tier: course.tier,
    paper: known.paper || papers.map((p) => p.name).join(' or '),
    topic,
    specificationReference: reference(said.specificationReference, course.course),
    assessmentObjective: ao ? 'AO' + ao : '',
    skill: text(said.skill, 80),
    questionType: questionForm(question),
    difficulty: readDifficulty(said.difficulty),
    estimatedMinutes: Math.max(1, Math.round(question.marks * pace)),
    requiredPractical: text(said.requiredPractical, 120),
    validationStatus: 'unreviewed',
  };
}
