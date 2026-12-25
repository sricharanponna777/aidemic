import type { QuestionMetadata } from '@/types';

/**
 * The parts of question metadata a browser needs: reading it safely, and keeping it true
 * when a teacher edits or publishes. Filling it in is src/lib/ai/describeQuestion.ts.
 */

const DIFFICULTIES = ['Easy', 'Medium', 'Hard'] as const;
const STATUSES = ['unreviewed', 'checked', 'approved'] as const;
/** The marks from which a written question is an extended response, as in a mock (LINK_FROM). */
const EXTENDED_FROM = 6;

const str = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';

export const readDifficulty = (value: unknown): QuestionMetadata['difficulty'] =>
  DIFFICULTIES.find((level) => level.toLowerCase() === str(value, 20).toLowerCase()) ?? '';

/** What kind of question it is, read from the question itself, so the two cannot disagree. */
export function questionForm(question: { questionType: string; marks: number; isCalculation?: boolean; listening?: boolean }) {
  if (question.listening) return 'Listening';
  if (question.questionType === 'mcq') return 'Multiple choice';
  if (question.questionType === 'plot') return 'Graph plotting';
  if (question.questionType === 'diagram') return 'Diagram completion';
  if (question.isCalculation) return 'Structured calculation';
  return question.marks >= EXTENDED_FROM ? 'Extended response' : 'Short answer';
}

/** Stored or posted metadata in its proper shape, or undefined when there is none. */
export function coerceQuestionMetadata(raw: unknown): QuestionMetadata | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const value = raw as Record<string, unknown>;
  const minutes = Number(value.estimatedMinutes);
  return {
    examBoard: str(value.examBoard, 40),
    specification: str(value.specification, 160),
    subject: str(value.subject, 80),
    tier: str(value.tier, 40),
    paper: str(value.paper, 120),
    topic: str(value.topic, 300),
    specificationReference: str(value.specificationReference, 20),
    assessmentObjective: str(value.assessmentObjective, 10),
    skill: str(value.skill, 80),
    questionType: str(value.questionType, 40),
    difficulty: readDifficulty(value.difficulty),
    estimatedMinutes: Number.isFinite(minutes) ? Math.min(180, Math.max(1, Math.round(minutes))) : 1,
    requiredPractical: str(value.requiredPractical, 120),
    validationStatus: STATUSES.find((status) => status === value.validationStatus) ?? 'unreviewed',
  };
}

type Described = {
  questionType: string;
  marks: number;
  isCalculation?: boolean;
  metadata?: QuestionMetadata;
};

/** A question after a teacher's edit: new marks change its time and may change its form. */
export function withEditedMarks<T extends Described>(question: T, before: Described | undefined): T {
  if (!question.metadata || !before?.marks || question.marks === before.marks) return question;
  const minutes = Math.round((question.metadata.estimatedMinutes * question.marks) / before.marks);
  return {
    ...question,
    metadata: { ...question.metadata, questionType: questionForm(question), estimatedMinutes: Math.max(1, minutes || 1) },
  };
}

export const withStatus = <T extends { metadata?: QuestionMetadata }>(
  question: T,
  validationStatus: QuestionMetadata['validationStatus']
): T => (question.metadata ? { ...question, metadata: { ...question.metadata, validationStatus } } : question);
