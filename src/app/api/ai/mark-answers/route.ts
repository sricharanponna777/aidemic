import { NextResponse, after } from 'next/server';
import { readExamBody } from '@/lib/ai/readExamBody';
import { createClient } from '@/lib/supabase-server';
import { getSessionUser } from '@/lib/sessionUser';
import { createAdminClient, tryCreateAdminClient } from '@/lib/supabase-admin';
import { getSavedSpecLabel } from '@/lib/ai/subjectConfig';
import { loadMock, MockError, updateMock, type StoredMock, type Run } from '@/lib/mocks/server';
import { MAX_QUESTIONS as MOCK_MAX_QUESTIONS, uuid } from '@/lib/mocks/model';
import { recordMarkingEvidence } from '@/lib/mastery/fromMarking';
import { awardXp } from '@/lib/gamification/award';
import { loadOwnedPaper } from '@/lib/papers/loadPaper';
import { coerceTranscript, countAnsweredEntries, transcriptToAnswers } from '@/lib/papers/transcript';
import { buildAIHeaders, getAIConfig, getMissingHostedKeyError } from '@/lib/ai/config';
import { gradeBoundaryNote, gradeFromPercentage, nextGradeUp, topGrade as topGradeFor } from '@/lib/ai/gradeScales';
import { getSpecTier } from '@/lib/ai/qualifications';
import { buildCourseSection, promptSection } from '@/lib/ai/courseContext';
import { checkAiRateLimit } from '@/lib/ai/rateLimit';
import { createStageTimer, type StageTimer } from '@/lib/ai/timing';
import { evenParts, partSize } from '@/lib/ai/parts';
import { buildSpecString } from '@/lib/ai/subjectConfig';
import {
  extractChatMessageText,
  extractFromResponsesBody,
  extractJsonWithCoercer,
  tryExtractWithCoercer,
  type ChatCompletionsResponseBody,
  type OpenAIResponseBody,
} from '@/lib/ai/json';
import { normalizeMathNotation } from '@/lib/ai/math';
import { normalizePlotSpec } from '@/lib/ai/plotSpec';
import { normalizeDiagramTemplateSelection, resolveDiagramSpec } from '@/lib/ai/diagramTemplate';
import { safe, sanitizeFigureUrl, txt } from '@/lib/ai/text';
import { answerToText } from '@/lib/richText';
import { findMissingAnswers, irrelevantAnswerMessage, missingAnswerMessage } from '@/lib/lowEffort';
import { findIrrelevantAnswers } from '@/lib/ai/answerRelevance';
import {
  normalizeBoard,
  normalizeExamType,
  SUPPORTED_EXAM_BOARDS,
  SUPPORTED_EXAM_BOARDS_LABEL,
  SUPPORTED_EXAM_TYPES,
  SUPPORTED_EXAM_TYPES_LABEL,
  SUPPORTED_SUBJECTS,
  type SupportedSubject,
} from '@/lib/ai/validation';
import { markPlotAnswer } from '@/lib/plotMarking';
import { markDiagramAnswer } from '@/lib/diagramMarking';
import type { DiagramSpec, DiagramTemplateSelection, PaperQuestion, PaperTranscriptEntry, PlotSpec, QuestionMetadata } from '@/types';
import { coerceQuestionMetadata } from '@/lib/questionMetadata';
import { isLanguageSubject } from '@/lib/curriculum/languages';

type MarkingQuestion = {
  questionType: 'open' | 'mcq' | 'plot' | 'diagram';
  question: string;
  marks: number;
  commandWord: string;
  isCalculation: boolean;
  options: string[];
  correctOption: '' | 'A' | 'B' | 'C' | 'D';
  markScheme: string[];
  modelAnswer: string;
  skillsAssessed: string[];
  figureUrl?: string;
  sourceTitle: string;
  sourceUrl: string;
  plotSpec: PlotSpec | null;
  diagramSpec: DiagramSpec | null;
  diagramTemplate: DiagramTemplateSelection | null;
  /** A listening question's recording, word for word: what the student heard. Server-authored. */
  transcript?: string;
  /** Kept only so a printed paper's saved attempt carries it; the marker is not shown it. */
  metadata?: QuestionMetadata;
};

type MarkedAnswer = {
  questionIndex: number;
  marksAwarded: number;
  maxMarks: number;
  band: string;
  feedback: string;
  strengths: string[];
  improvements: string[];
  weaknessTags: string[];
  exemplarAnswer: string;
};

type AIMarkingReport = {
  markedAnswers: MarkedAnswer[];
  summary: string;
  weaknessAnalysis: string[];
  gradeBoostAdvice: string[];
};

interface MarkAnswersPayload {
  mockId?: string;
  mockPaperId?: string;
  runId?: string;
  assignmentId?: string;
  /** Printed paper being marked from a photographed, transcribed attempt. */
  paperId?: string;
  /** Student-confirmed transcript for that paper. */
  transcript?: unknown;
  /** 'mock' | 'practice'. Only used to weight Learning Spine evidence. */
  attemptMode?: string;
  topic?: string;
  subject?: string;
  examBoard?: string;
  examType?: string;
  specification?: string;
  sourceMaterial?: string;
  questions?: unknown;
  answers?: unknown;
}

// Shape of the assignment row + curriculum chain fetched for assignment-mode
// marking. Matches the nested select the take-assignment page uses.
type AssignmentJoinRow = {
  id: string;
  title: string;
  class_id: string;
  questions_payload: unknown;
  source_material: string | null;
  allow_reattempts: boolean;
  topic_id: string | null;
  subtopic_id: string | null;
  learning_objective_id: string | null;
  classes: {
    specifications: {
      name: string;
      tier: string | null;
      subjects: { name: string; exam_boards: { name: string; qualifications: { name: string } | null } | null } | null;
    } | null;
  } | null;
};

// Question types whose marks are computed by code, never by the model.
const DETERMINISTIC_QUESTION_TYPES = new Set(['mcq', 'plot', 'diagram']);

// A mock paper's limit, the largest set anything here marks.
const MAX_QUESTIONS = MOCK_MAX_QUESTIONS;
// An Edexcel A-Level language essay carries 50 (src/lib/mocks/languagePapers.ts).
const MAX_MARK_VALUE = 50;
// Long enough for an English essay of about 2,000 words.
const MAX_ANSWER_CHARS = 12000;
// Every text of an English paper: its extracts, poems and unseen sources together.
const MAX_SOURCE_CHARS = 30000;
// A full attempt can have up to MAX_QUESTIONS questions, each needing a feedback/
// strengths/improvements/weaknessTags/exemplarAnswer entry -- 2000 was tuned for a single
// question and was silently truncating (finish_reason: "length") on realistic multi-question
// attempts, especially with reasoning models that also spend part of this budget on
// (otherwise-invisible) reasoning tokens before writing the visible JSON.
const MARKING_MAX_OUTPUT_TOKENS = 8000;
const MAX_AI_RESPONSE_LOG_TEXT = 12000;

const truncateForLog = (value: string) =>
  value.length > MAX_AI_RESPONSE_LOG_TEXT
    ? `${value.slice(0, MAX_AI_RESPONSE_LOG_TEXT)}... [truncated ${value.length - MAX_AI_RESPONSE_LOG_TEXT} chars]`
    : value;

const logInvalidMarkingJson = (source: string, payload: unknown) => {
  try {
    const serialized = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
    console.error(`[mark-answers] AI response was not valid marking JSON (${source})`, truncateForLog(serialized || ''));
  } catch (err) {
    console.error(`[mark-answers] AI response was not valid marking JSON (${source})`, payload, err);
  }
};

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['markedAnswers', 'summary', 'weaknessAnalysis', 'gradeBoostAdvice'],
  properties: {
    markedAnswers: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'questionIndex',
          'marksAwarded',
          'maxMarks',
          'band',
          'feedback',
          'strengths',
          'improvements',
          'weaknessTags',
          'exemplarAnswer',
        ],
        properties: {
          questionIndex: { type: 'number' },
          marksAwarded: { type: 'number' },
          maxMarks: { type: 'number' },
          band: { type: 'string' },
          feedback: { type: 'string' },
          strengths: {
            type: 'array',
            items: { type: 'string' },
          },
          improvements: {
            type: 'array',
            items: { type: 'string' },
          },
          weaknessTags: {
            type: 'array',
            items: { type: 'string' },
          },
          exemplarAnswer: { type: 'string' },
        },
      },
    },
    summary: { type: 'string' },
    weaknessAnalysis: {
      type: 'array',
      items: { type: 'string' },
    },
    gradeBoostAdvice: {
      type: 'array',
      items: { type: 'string' },
    },
  },
};

const coerceMarkingReport = (value: unknown): AIMarkingReport | null => {
  if (!value || typeof value !== 'object') return null;
  const direct = value as { markedAnswers?: unknown; summary?: unknown; weaknessAnalysis?: unknown; gradeBoostAdvice?: unknown };
  if (Array.isArray(direct.markedAnswers)) {
    return {
      markedAnswers: direct.markedAnswers as MarkedAnswer[],
      summary: typeof direct.summary === 'string' ? direct.summary : '',
      weaknessAnalysis: Array.isArray(direct.weaknessAnalysis) ? (direct.weaknessAnalysis as string[]) : [],
      gradeBoostAdvice: Array.isArray(direct.gradeBoostAdvice) ? (direct.gradeBoostAdvice as string[]) : [],
    };
  }

  const nestedCandidates = Object.values(value as Record<string, unknown>);
  for (const candidate of nestedCandidates) {
    const nested = coerceMarkingReport(candidate);
    if (nested) return nested;
  }
  return null;
};

const extractJson = (rawText: string): AIMarkingReport | null => extractJsonWithCoercer(rawText, coerceMarkingReport);

const extractReportFromResponsesBody = (body: OpenAIResponseBody): AIMarkingReport | null => {
  return extractFromResponsesBody(body, coerceMarkingReport, extractJson);
};

const parseMarks = (value: unknown) => {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue)) return null;
  const integerValue = Math.floor(numberValue);
  if (integerValue < 1 || integerValue > MAX_MARK_VALUE) return null;
  return integerValue;
};

const clampAwardedMarks = (value: unknown, maxMarks: number) => {
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue)) return 0;
  return Math.min(Math.max(Math.round(numberValue), 0), maxMarks);
};

const normalizeStringList = (value: unknown, subject: string, maxItems: number, maxLength: number) => {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => normalizeMathNotation(safe(String(item || '')), subject))
    .map((item) => txt(item, maxLength))
    .filter(Boolean)
    .slice(0, maxItems);
};

const normalizeOptions = (value: unknown, subject: string) => {
  if (!Array.isArray(value)) return [];
  const options = value
    .map((item) => txt(normalizeMathNotation(safe(String(item || '')), subject), 260))
    .filter(Boolean)
    .slice(0, 4);
  const unique = new Set(options.map((option) => option.toLowerCase()));
  return unique.size === options.length ? options : [];
};

const normalizeQuestion = (value: unknown, subject: string): MarkingQuestion | null => {
  if (!value || typeof value !== 'object') return null;
  const question = value as Partial<MarkingQuestion>;
  const marks = parseMarks(question.marks);
  if (marks === null) return null;
  const questionType =
    question.questionType === 'mcq'
      ? 'mcq'
      : question.questionType === 'plot'
        ? 'plot'
        : question.questionType === 'diagram'
          ? 'diagram'
          : 'open';
  const options = questionType === 'mcq' ? normalizeOptions(question.options, subject) : [];
  const correctOption = txt((question.correctOption || '').toUpperCase(), 1) as MarkingQuestion['correctOption'];
  const plotSpec = questionType === 'plot' ? normalizePlotSpec(question.plotSpec) : null;
  const diagramTemplateSelection = questionType === 'diagram' ? normalizeDiagramTemplateSelection(question.diagramTemplate) : null;
  const diagramSpec = questionType === 'diagram' ? resolveDiagramSpec(question.diagramSpec, diagramTemplateSelection) : null;

  const metadata = coerceQuestionMetadata(question.metadata);
  const normalized: MarkingQuestion = {
    questionType:
      questionType === 'plot' && !plotSpec
        ? 'open'
        : questionType === 'diagram' && !diagramSpec
          ? 'open'
          : questionType,
    // The generator allows this much question text; cutting it shorter hid part of the
    // question from the marker.
    question: txt(
      normalizeMathNotation(safe(question.question || ''), subject),
      subject === 'english language' ? 9000 : isLanguageSubject(subject) ? 4000 : 2600
    ),
    marks,
    commandWord: txt(safe(question.commandWord || ''), 80),
    isCalculation: Boolean(question.isCalculation),
    options,
    correctOption: questionType === 'mcq' ? correctOption : '',
    markScheme: normalizeStringList(question.markScheme, subject, 10, 320),
    modelAnswer: txt(normalizeMathNotation(safe(question.modelAnswer || ''), subject), 1400),
    skillsAssessed: normalizeStringList(question.skillsAssessed, subject, 6, 80),
    figureUrl: sanitizeFigureUrl(question.figureUrl || ''),
    sourceTitle: txt(safe(question.sourceTitle || ''), 160),
    sourceUrl: sanitizeFigureUrl(question.sourceUrl || ''),
    plotSpec,
    diagramSpec,
    diagramTemplate: diagramTemplateSelection && diagramTemplateSelection.templateId && diagramSpec ? diagramTemplateSelection : null,
    ...(typeof question.transcript === 'string' && question.transcript.trim()
      ? { transcript: txt(safe(question.transcript), 6000) }
      : {}),
    ...(metadata ? { metadata } : {}),
  };

  // The same rules publishing (verifyQuestions) and printing (coercePaperQuestions) apply:
  // an MCQ needs 2-4 options and a correct letter among them, and only an open question
  // needs a written mark scheme -- MCQs are marked by their key, plot and diagram questions
  // by their spec. Stricter rules here dropped questions those paths had accepted.
  if (!normalized.question) return null;
  if (normalized.questionType === 'open' && normalized.markScheme.length === 0) return null;
  if (normalized.questionType === 'mcq') {
    const validCorrectOptions = ['A', 'B', 'C', 'D'].slice(0, normalized.options.length);
    if (normalized.options.length < 2 || normalized.options.length > 4 || !validCorrectOptions.includes(normalized.correctOption)) return null;
  }
  return normalized;
};

export const normalizePayload = (raw: MarkAnswersPayload) => {
  const subject = txt(typeof raw.subject === 'string' ? raw.subject.toLowerCase() : '', 60);
  const rawAnswers = Array.isArray(raw.answers) ? raw.answers : [];
  // Each answer is paired with its question by original position BEFORE any question is
  // dropped. Pairing after filtering read answers by the filtered position, so every answer
  // after a dropped question was marked against the wrong one.
  const pairs = (Array.isArray(raw.questions) ? raw.questions : [])
    .slice(0, MAX_QUESTIONS)
    .map((question, index) => ({ question: normalizeQuestion(question, subject), answer: rawAnswers[index] }))
    .filter((pair): pair is { question: MarkingQuestion; answer: unknown } => pair.question !== null);
  const questions = pairs.map((pair) => pair.question);
  // Typed answers arrive as editor HTML; the marker reads markdown + LaTeX, and safe() would
  // strip the maths nodes outright.
  const answers = pairs.map((pair) => txt(safe(answerToText(String(pair.answer || ''))), MAX_ANSWER_CHARS));

  return {
    topic: txt(raw.topic || '', 200),
    subject,
    examBoard: normalizeBoard(raw.examBoard),
    examType: normalizeExamType(raw.examType),
    specification: txt(raw.specification || '', 280),
    sourceMaterial: txt(raw.sourceMaterial || '', MAX_SOURCE_CHARS),
    questions,
    answers,
  };
};

const getBand = (marksAwarded: number, maxMarks: number) => {
  if (marksAwarded <= 0) return 'No credit yet';
  const ratio = marksAwarded / Math.max(maxMarks, 1);
  if (ratio >= 0.85) return 'Top band';
  if (ratio >= 0.65) return 'Secure';
  if (ratio >= 0.4) return 'Developing';
  return 'Limited';
};

/**
 * Map the model's `markedAnswers` back onto question positions.
 *
 * Server-marked questions (MCQ, plot, diagram) are stripped from the prompt, so
 * the indices sent to the model have gaps. It is told to echo them verbatim, and
 * normally does — but if it renumbers 0..n-1 anyway, an index lookup would mark
 * question 5's answer against question 0. So: trust the indices only when they
 * are a subset of what was actually sent, and otherwise fall back to matching by
 * position within the sent subset, which is what a renumbering model produced.
 */
export const indexMarkedAnswers = (aiAnswers: MarkedAnswer[], questions: MarkingQuestion[], onlyIndices?: Set<number>) => {
  const sentIndices = questions
    .map((question, index) => (DETERMINISTIC_QUESTION_TYPES.has(question.questionType) ? -1 : index))
    .filter((index) => index >= 0 && (!onlyIndices || onlyIndices.has(index)));
  const sent = new Set(sentIndices);

  const byIndex = new Map<number, MarkedAnswer>();
  const trustIndices = aiAnswers.every((answer) => sent.has(Math.floor(Number(answer?.questionIndex))));

  if (trustIndices) {
    for (const answer of aiAnswers) byIndex.set(Math.floor(Number(answer.questionIndex)), answer);
    return byIndex;
  }

  console.warn(
    '[mark-answers] model returned questionIndex values outside the set it was sent; falling back to positional mapping',
    JSON.stringify({ sent: sentIndices, received: aiAnswers.map((a) => a?.questionIndex) })
  );
  aiAnswers.forEach((answer, position) => {
    const target = sentIndices[position];
    if (target !== undefined) byIndex.set(target, answer);
  });
  return byIndex;
};

/**
 * Model-marked questions the student answered but the report has no entry for.
 *
 * normalizeMarkedAnswers would score each of these 0 with generic feedback --
 * a silent wrong mark on an answer nobody looked at -- so they are re-marked
 * instead.
 */
export const findSkippedQuestions = (
  report: AIMarkingReport,
  questions: MarkingQuestion[],
  answers: string[]
): Set<number> => {
  const byIndex = indexMarkedAnswers(report.markedAnswers, questions);
  const skipped = new Set<number>();
  questions.forEach((question, index) => {
    if (DETERMINISTIC_QUESTION_TYPES.has(question.questionType)) return;
    if (!answers[index]?.trim()) return;
    if (!byIndex.has(index)) skipped.add(index);
  });
  return skipped;
};

/** Fold a retry's entries into the first report. Every entry is rewritten onto
 *  its resolved index, so the merged report's indices are all trusted. */
export const mergeMarkingReports = (
  first: AIMarkingReport,
  retry: AIMarkingReport,
  questions: MarkingQuestion[],
  retried: Set<number>
): AIMarkingReport => {
  const byIndex = indexMarkedAnswers(first.markedAnswers, questions);
  for (const [index, answer] of indexMarkedAnswers(retry.markedAnswers, questions, retried)) {
    if (retried.has(index)) byIndex.set(index, answer);
  }
  return {
    ...first,
    markedAnswers: [...byIndex.entries()]
      .sort(([a], [b]) => a - b)
      .map(([index, answer]) => ({ ...answer, questionIndex: index })),
  };
};

/** Model-marked answers per marking request. Marking time grows with the length of the reply,
 *  so groups of this size marked side by side take about one group's time. */
const ANSWERS_PER_MARKING_GROUP = 4;

/** The model-marked question indices in contiguous groups, as even as possible. */
export const markingGroups = (questions: MarkingQuestion[]): Set<number>[] => {
  const indices = questions.flatMap((question, index) => (DETERMINISTIC_QUESTION_TYPES.has(question.questionType) ? [] : [index]));
  let start = 0;
  return evenParts(indices.length, partSize(ANSWERS_PER_MARKING_GROUP)).map((size) => new Set(indices.slice(start, (start += size))));
};

/**
 * One report from the groups' reports. Each entry is resolved onto its own group's indices,
 * so a group that renumbered from zero cannot land on another group's question; a failed
 * group (null) contributes nothing, and findSkippedQuestions then re-marks its answers.
 * Each summary is about its own questions, so they are joined; advice lists are interleaved
 * so every group's first point survives the six-item cap.
 */
export const mergeGroupReports = (
  reports: Array<AIMarkingReport | null>,
  groups: Set<number>[],
  questions: MarkingQuestion[]
): AIMarkingReport => {
  const present = reports.filter((report): report is AIMarkingReport => report !== null);
  const strings = (items: unknown[]) => [...new Set(items.flatMap((item) => (typeof item === 'string' && item.trim() ? [item.trim()] : [])))];
  const interleave = (lists: unknown[][]) =>
    Array.from({ length: Math.max(0, ...lists.map((list) => list.length)) }, (_, k) => lists.map((list) => list[k])).flat();
  return {
    markedAnswers: reports
      .flatMap((report, group) =>
        report
          ? [...indexMarkedAnswers(report.markedAnswers, questions, groups[group])].map(([questionIndex, answer]) => ({ ...answer, questionIndex }))
          : []
      )
      .sort((a, b) => a.questionIndex - b.questionIndex),
    summary: strings(present.map((report) => report.summary)).join(' '),
    weaknessAnalysis: strings(present.flatMap((report) => report.weaknessAnalysis)),
    gradeBoostAdvice: strings(interleave(present.map((report) => report.gradeBoostAdvice))),
  };
};

const normalizeMarkedAnswers = (aiReport: AIMarkingReport | null, questions: MarkingQuestion[], answers: string[]) => {
  const aiAnswers = Array.isArray(aiReport?.markedAnswers) ? aiReport.markedAnswers : [];
  const aiAnswerByIndex = indexMarkedAnswers(aiAnswers, questions);

  return questions.map((question, index) => {
    if (question.questionType === 'plot') {
      if (!question.plotSpec) {
        return {
          questionIndex: index,
          marksAwarded: 0,
          maxMarks: question.marks,
          band: 'No answer',
          feedback: 'This plot question could not be marked (missing chart data).',
          strengths: [],
          improvements: [],
          weaknessTags: [],
          exemplarAnswer: question.modelAnswer,
        };
      }
      const parsedSubmission = (() => {
        try {
          return JSON.parse(answers[index] || '');
        } catch {
          return null;
        }
      })();
      const result = markPlotAnswer(question.plotSpec, parsedSubmission, question.marks);
      return { questionIndex: index, ...result };
    }

    if (question.questionType === 'diagram') {
      if (!question.diagramSpec) {
        return {
          questionIndex: index,
          marksAwarded: 0,
          maxMarks: question.marks,
          band: 'No answer',
          feedback: 'This diagram question could not be marked (missing diagram data).',
          strengths: [],
          improvements: [],
          weaknessTags: [],
          exemplarAnswer: question.modelAnswer,
        };
      }
      const parsedSubmission = (() => {
        try {
          return JSON.parse(answers[index] || '');
        } catch {
          return null;
        }
      })();
      const result = markDiagramAnswer(question.diagramSpec, parsedSubmission, question.marks);
      return { questionIndex: index, ...result };
    }

    if (question.questionType === 'mcq') {
      const selectedOption = answers[index]?.trim().toUpperCase();
      const isCorrect = selectedOption === question.correctOption;
      const correctOptionIndex = ['A', 'B', 'C', 'D'].indexOf(question.correctOption);
      const correctOptionText = correctOptionIndex >= 0 ? question.options[correctOptionIndex] : '';

      return {
        questionIndex: index,
        marksAwarded: isCorrect ? question.marks : 0,
        maxMarks: question.marks,
        band: isCorrect ? 'Correct' : selectedOption ? 'Incorrect' : 'No answer',
        feedback: isCorrect
          ? `Correct. ${question.modelAnswer}`
          : selectedOption
            ? `The correct answer was ${question.correctOption}${correctOptionText ? `: ${correctOptionText}` : ''}. ${question.modelAnswer}`
            : 'No answer was entered.',
        strengths: isCorrect ? ['Selected the correct option.'] : [],
        improvements: isCorrect ? [] : ['Review the correct option and the reasoning behind it.'],
        weaknessTags: isCorrect ? [] : ['MCQ accuracy'],
        exemplarAnswer: `Correct answer: ${question.correctOption}${correctOptionText ? ` - ${correctOptionText}` : ''}\n\n${question.modelAnswer}`,
      };
    }

    const aiAnswer = aiAnswerByIndex.get(index);
    const marksAwarded = answers[index]?.trim()
      ? clampAwardedMarks(aiAnswer?.marksAwarded, question.marks)
      : 0;
    const isFullMarks = marksAwarded >= question.marks;

    return {
      questionIndex: index,
      marksAwarded,
      maxMarks: question.marks,
      band: txt(safe(isFullMarks ? 'Full marks' : aiAnswer?.band || getBand(marksAwarded, question.marks)), 80),
      feedback: txt(
        safe(
          isFullMarks
            ? aiAnswer?.feedback || 'Full marks. This answer met the mark scheme.'
            : aiAnswer?.feedback || (answers[index]?.trim() ? 'Response marked against the generated mark scheme.' : 'No answer was entered.')
        ),
        900
      ),
      strengths: normalizeStringList(aiAnswer?.strengths, '', 4, 180),
      improvements: isFullMarks ? [] : normalizeStringList(aiAnswer?.improvements, '', 4, 220),
      weaknessTags: isFullMarks ? [] : normalizeStringList(aiAnswer?.weaknessTags, '', 5, 80),
      exemplarAnswer: txt(
        normalizeMathNotation(safe(aiAnswer?.exemplarAnswer || question.modelAnswer), ''),
        1600
      ),
    };
  });
};

const buildFinalReport = (
  aiReport: AIMarkingReport | null,
  payload: ReturnType<typeof normalizePayload>
) => {
  const markedAnswers = normalizeMarkedAnswers(aiReport, payload.questions, payload.answers);
  const totalMarksAwarded = markedAnswers.reduce((sum, item) => sum + item.marksAwarded, 0);
  const totalAvailableMarks = payload.questions.reduce((sum, item) => sum + item.marks, 0);
  const percentage = totalAvailableMarks > 0 ? Math.round((totalMarksAwarded / totalAvailableMarks) * 100) : 0;
  const examType = payload.examType || 'gcse';
  const specTier = getSpecTier(payload.specification, examType);
  const predictedGrade = gradeFromPercentage(percentage, examType, specTier, payload.examBoard);
  const targetGrade = nextGradeUp(predictedGrade, examType, specTier);
  const topGrade = topGradeFor(examType, specTier);
  const fullMarksAttempt = totalAvailableMarks > 0 && totalMarksAwarded >= totalAvailableMarks;

  const nonFullWeaknessTags = markedAnswers
    .filter((item) => item.marksAwarded < item.maxMarks)
    .flatMap((item) => item.weaknessTags)
    .filter(Boolean);
  const weaknessAnalysis = fullMarksAttempt
    ? []
    : nonFullWeaknessTags.length > 0
      ? [`Main pattern to fix: ${nonFullWeaknessTags[0]}.`]
      : normalizeStringList(aiReport?.weaknessAnalysis, payload.subject, 6, 260);
  if (!fullMarksAttempt && weaknessAnalysis.length === 0) {
    weaknessAnalysis.push(
      'Use more precise exam wording and make every mark visible in the answer.'
    );
  }

  const gradeBoostAdvice = normalizeStringList(aiReport?.gradeBoostAdvice, payload.subject, 6, 320);
  if (targetGrade && predictedGrade !== topGrade) {
    const targetMentioned = gradeBoostAdvice.some((item) => item.includes(targetGrade));
    if (!targetMentioned) {
      gradeBoostAdvice.unshift(
        `To move from ${predictedGrade} to ${targetGrade}, rewrite the lowest-scoring answers with clearer knowledge, direct application to the question context, and one extra linked reason or judgement.`
      );
    }
  }

  if (gradeBoostAdvice.length === 0) {
    gradeBoostAdvice.push(`Keep ${topGrade} secure by practising the highest-mark questions under timed conditions and checking every judgement against the mark scheme.`);
  }

  return {
    markedAnswers,
    totalMarksAwarded,
    totalAvailableMarks,
    percentage,
    predictedGrade,
    targetGrade,
    summary: txt(
      safe(aiReport?.summary || `You scored ${totalMarksAwarded} out of ${totalAvailableMarks} on this generated practice set.`),
      900
    ),
    weaknessAnalysis,
    gradeBoostAdvice,
    gradeBoundaryNote: gradeBoundaryNote(examType, specTier),
  };
};

const aiMarkAnswers = async (
  payload: ReturnType<typeof normalizePayload>,
  timer: StageTimer,
  /** Mark only these question indices (a retry for ones the model skipped). */
  onlyIndices?: Set<number>
): Promise<AIMarkingReport> => {
  const config = getAIConfig();

  const serverMarkedNotes = [
    payload.questions.some((question) => question.transcript)
      ? '- A question with a recordingTranscript was answered from a recording the student heard and never saw: the transcript is exactly what was said. Mark a comprehension answer against what the recording says. Mark a dictation (the student writes down what they heard) word by word against the transcript: credit each word whose spelling is right, or recognisably the word heard as the mark scheme allows, and never credit a word that is not in the recording.'
      : '',
    payload.questions.some((question) => question.questionType === 'mcq')
      ? '- Some questions were multiple-choice, marked automatically by the server against the stored correct option (excluded from the attempt below); do not attempt to grade them, but you may reference them in summary/weaknessAnalysis/gradeBoostAdvice.'
      : '',
    payload.questions.some((question) => question.questionType === 'plot')
      ? '- Some questions were chart-plotting questions marked automatically by the server (excluded from the attempt below); do not attempt to grade them, but you may reference chart-drawing skill in summary/weaknessAnalysis/gradeBoostAdvice if the topic warrants it.'
      : '',
    payload.questions.some((question) => question.questionType === 'diagram')
      ? '- Some questions were diagram-completion questions marked automatically by the server (excluded from the attempt below); do not attempt to grade them, but you may reference diagram-labelling skill in summary/weaknessAnalysis/gradeBoostAdvice if the topic warrants it.'
      : '',
  ];

  const system = [
    'You are a senior examiner for the exact course described below. You mark student answers exactly as a trained examiner for this exam board would: consistently, fairly, and strictly against the mark scheme.',
    promptSection('1. OUTPUT CONTRACT', [
      'Return ONLY one JSON object that matches the schema exactly: {"markedAnswers": [...], "summary": string, "weaknessAnalysis": [...], "gradeBoostAdvice": [...]}. No prose or code fences outside it.',
      // Server-marked questions are removed from the attempt, so the indices that
      // remain have gaps in them. "zero-based" used to invite renumbering 0..n-1,
      // which would mark each answer against the wrong question.
      '- Exactly one markedAnswers entry for EVERY question in the attempt, in the same order. Never skip a question, even a blank one.',
      '- Copy each questionIndex exactly as given. They are NOT consecutive, because server-marked questions were removed. Never renumber them.',
      '- maxMarks: copy the question\'s maxMarks exactly.',
      '- The output must parse with JSON.parse().',
    ]),
    buildCourseSection(payload, 'assess'),
    promptSection('3. HOW TO AWARD MARKS', [
      '- marksAwarded is a whole number from 0 to maxMarks. Never exceed maxMarks, never go below 0, never use fractions.',
      '- A blank, illegible or irrelevant answer scores 0. Never award marks for content the student did not write, and never infer what they "meant".',
      '- The markScheme is the authority. Award each marking point only when the student\'s answer clearly contains it. The modelAnswer shows one full-mark answer; it is not the only one.',
      '- Credit correct alternatives the mark scheme does not list when this course would credit them. Do not credit wrong or contradictory statements, and where a student gives a right and a wrong answer to the same point, do not credit that point.',
      '- Calculations: credit correct method, working, final answer and units as the mark scheme allocates them. Apply error carried forward: a later step done correctly from an earlier wrong value still earns its method marks. Exact wording is not required.',
      '- Extended or levels-marked answers: decide the level from the overall quality of knowledge, application, analysis and evaluation the mark value calls for, then the mark within it. Length alone earns nothing.',
      '- Ignore spelling and grammar unless the question or mark scheme assesses them (e.g. technical accuracy in English, key scientific terms that must be spelt correctly to be unambiguous).',
      '- Mark every question independently. Do not let one answer raise or lower the mark of another.',
      ...serverMarkedNotes,
    ]),
    promptSection('4. FEEDBACK FIELDS', [
      '- feedback: specific to this student\'s answer: which marking points they earned and exactly where marks were lost.',
      '- If a question earns full marks, leave its improvements and weaknessTags empty.',
      // These tags are shown verbatim to students AND parents. Left unconstrained
      // the model emitted identifiers ("confusion-osmosis-ions", "missing_keyword:x"),
      // which read as internal keys on the parent dashboard. weaknesses.ts still
      // rewrites what is already stored; this stops new ones being written.
      '- weaknessTags: 2-5 words of plain English naming the concept the student got wrong, capitalised like a title ("Osmosis and ion movement"). Never slugs, snake_case, kebab-case, codes or prefixes.',
      '- exemplarAnswer: a full-mark answer to this question for this course and tier, consistent with the mark scheme.',
      '- weaknessAnalysis: aggregate repeated weaknesses across the attempt.',
      '- gradeBoostAdvice: concrete next steps to raise the grade by at least one level on this course and tier.',
      '- Never state a grade, grade boundary or predicted grade; the server computes those.',
      '- Keep all text concise: feedback ≤30 words, strengths/improvements ≤1 item each, exemplarAnswer ≤40 words, summary ≤20 words.',
    ]),
    promptSection('5. FINAL VALIDATION', [
      'Before responding, silently check: one entry per question with its exact questionIndex; every marksAwarded an integer within 0..maxMarks; every mark traceable to a marking point the student actually wrote; blank answers at 0; full-mark answers with empty improvements and weaknessTags; valid JSON. Fix anything that fails. Do not reveal this check.',
    ]),
  ]
    .filter(Boolean)
    .join('\n\n');

  const attempt = payload.questions
    .map((question, index) => ({
      questionIndex: index,
      questionType: question.questionType,
      question: question.question,
      maxMarks: question.marks,
      commandWord: question.commandWord,
      isCalculation: question.isCalculation,
      options: question.options,
      correctOption: question.correctOption,
      skillsAssessed: question.skillsAssessed,
      markScheme: question.markScheme,
      modelAnswer: question.modelAnswer,
      ...(question.transcript ? { recordingTranscript: question.transcript } : {}),
      studentAnswer: payload.answers[index] || '',
    }))
    // MCQ, plot and diagram are all marked deterministically by
    // normalizeMarkedAnswers, so none of them belong in the prompt. MCQs used to
    // be sent anyway with their options, mark scheme and model answer attached,
    // which is pure latency and token spend on questions whose marks the model
    // was explicitly told not to decide.
    .filter((item) => !DETERMINISTIC_QUESTION_TYPES.has(item.questionType))
    .filter((item) => !onlyIndices || onlyIndices.has(item.questionIndex));

  const user = [
    `Topic: ${payload.topic}`,
    payload.sourceMaterial ? `Source material:\n${payload.sourceMaterial}` : '',
    'Mark this attempt:',
    JSON.stringify({ attempt }, null, 2),
  ].filter(Boolean).join('\n\n');

  const commonHeaders = buildAIHeaders(config);

  // OpenRouter: skip /responses (unsupported) and go straight to chat
  if (!config.isOpenRouter) {
    const responsesResponse = await timer.step('aiResponsesMs', () =>
      fetch(`${config.baseUrl}/responses`, {
        method: 'POST',
        headers: commonHeaders,
        body: JSON.stringify({
          model: config.model,
          temperature: 0,
          max_output_tokens: MARKING_MAX_OUTPUT_TOKENS,
          input: [
            { role: 'system', content: [{ type: 'input_text', text: system }] },
            { role: 'user', content: [{ type: 'input_text', text: user }] },
          ],
          text: { format: { type: 'json_schema', name: 'exam_answer_marking', schema: SCHEMA, strict: true } },
        }),
      })
    );

    if (responsesResponse.ok) {
      const body = ((await responsesResponse.json().catch(() => ({}))) ?? {}) as OpenAIResponseBody;
      const parsed = extractReportFromResponsesBody(body);
      if (!parsed) {
        logInvalidMarkingJson('/responses', body);
        throw new Error('AI response was not valid marking JSON.');
      }
      return parsed;
    }
  }

  const responsesErrorText = '';

  const chatResponse = await timer.step('aiChatMs', () =>
    fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: commonHeaders,
      body: JSON.stringify({
        model: config.model,
        temperature: 0,
        max_tokens: MARKING_MAX_OUTPUT_TOKENS,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        ...(config.supportsJsonSchema
          ? { response_format: { type: 'json_schema', json_schema: { name: 'exam_answer_marking', schema: SCHEMA, strict: true } } }
          : { response_format: { type: 'json_object' } }),
      }),
    })
  );

  if (!chatResponse.ok) {
    // Provider error text stays in the server log; the student sees a plain message.
    console.error('[mark-answers] provider error', {
      responses: responsesErrorText,
      chatStatus: chatResponse.status,
      chat: (await chatResponse.text()).slice(0, 600),
    });
    throw new Error('The AI marker is unavailable right now. Please try again.');
  }

  const chatBody = ((await chatResponse.json().catch(() => ({}))) ?? {}) as ChatCompletionsResponseBody;
  const parsedField = tryExtractWithCoercer(chatBody.choices?.[0]?.message?.parsed, coerceMarkingReport, extractJson);
  if (parsedField) return parsedField;

  const chatMessage = chatBody.choices?.[0]?.message;
  const chatText = extractChatMessageText(chatBody);
  const parsed = extractJson(chatText);
  if (!parsed) {
    logInvalidMarkingJson('/chat/completions', {
      finishReason: chatBody.choices?.[0]?.finish_reason,
      usage: chatBody.usage,
      parsed: chatMessage?.parsed,
      content: chatText,
      rawMessage: chatMessage,
    });
    throw new Error('AI chat/completions response was not valid marking JSON.');
  }
  return parsed;
};

/** For calls that run side by side: their caller times them together as one stage. */
const untimed: StageTimer = {
  step: (_stage, fn) => Promise.resolve(fn()),
  record: () => {},
  done: () => {},
};

/**
 * Mark the model-marked answers in groups requested at once rather than in one long reply:
 * eight open answers took 15 s in one request on the bench, and full sets 45-75 s in
 * production. The prompt already has every question marked independently, so no group needs
 * anything from another. The whole attempt fails only if every group does; a failed group's
 * answers are re-marked by the caller's skipped-question retry.
 */
const aiMarkInGroups = async (payload: ReturnType<typeof normalizePayload>, timer: StageTimer): Promise<AIMarkingReport> => {
  const groups = markingGroups(payload.questions);
  if (groups.length === 1) return aiMarkAnswers(payload, timer);
  const settled = await timer.step('aiMarkGroupsMs', () =>
    Promise.allSettled(groups.map((group) => aiMarkAnswers(payload, untimed, group)))
  );
  const failures = settled.flatMap((outcome) => (outcome.status === 'rejected' ? [outcome.reason] : []));
  if (failures.length === settled.length) throw failures[0];
  if (failures.length > 0) {
    console.warn('[mark-answers] marking groups failed; their answers are retried', failures.map(String));
  }
  return mergeGroupReports(
    settled.map((outcome) => (outcome.status === 'fulfilled' ? outcome.value : null)),
    groups,
    payload.questions
  );
};

export async function POST(request: Request) {
  const timer = createStageTimer('mark-answers');
  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await timer.step('authMs', () => getSessionUser(supabase));
    if (authError || !authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const rawBody = await readExamBody(request) as MarkAnswersPayload | null;
    if (!rawBody) return NextResponse.json({ error: 'Invalid marking request.' }, { status: 400 });
    const assignmentId = typeof rawBody.assignmentId === 'string' ? txt(rawBody.assignmentId, 64) : '';
    // Spine weighting only: a timed mock is stronger evidence than casual
    // practice. Client-supplied and therefore forgeable, but at the same trust
    // level as exam_practice_attempts.attempt_mode, which the client already
    // writes directly. Deliberately not part of normalizePayload -- it is not
    // marking-prompt input, and assignment mode ignores it entirely.
    // A printed paper overrides it below from its own row, which the server set when it
    // created the sheet: paper mode is not at that client trust level.
    let attemptMode: 'mock' | 'practice' = rawBody.mockId || rawBody.attemptMode === 'mock' ? 'mock' : 'practice';
    const paperId = typeof rawBody.paperId === 'string' ? txt(rawBody.paperId, 64) : '';
    /** The time allowed on a printed mock paper; a practice paper has none. */
    let paperMinutes: number | null = null;

    if (assignmentId && paperId) {
      return NextResponse.json({ error: 'An attempt is either an assignment or a paper, not both.' }, { status: 400 });
    }

    let payload: ReturnType<typeof normalizePayload>;
    let adminClient: ReturnType<typeof createAdminClient> | null = null;
    let paperTranscript: PaperTranscriptEntry[] = [];
    let paperAttemptId = '';
    // Curriculum ids the source row already knows, so the spine does not have to
    // re-derive them from free text. Only assignments carry them today.
    let spineCurriculum: { topicId?: string | null; subtopicId?: string | null; learningObjectiveId?: string | null } | null = null;

    let timed: { mock: StoredMock; run: Run; minutes: number } | undefined;
    if (rawBody.mockId !== undefined) {
      if (!uuid(rawBody.mockId) || !uuid(rawBody.mockPaperId) || !uuid(rawBody.runId) || paperId || assignmentId) {
        return NextResponse.json({ error: 'Invalid mock attempt.' }, { status: 400 });
      }
      adminClient = createAdminClient();
      const mock = await loadMock(adminClient, authData.user.id, rawBody.mockId);
      const run = mock.runs[rawBody.mockPaperId];
      const paper = mock.papers.find(p => p.id === rawBody.mockPaperId);
      if (!paper || !run || run.id !== rawBody.runId) throw new MockError('Attempt not found.', 404);
      if (run.state === 'marked') return NextResponse.json({ success: true, report: run.report });
      if (run.state !== 'locked') throw new MockError('Submit your answers first.', 409);
      timed = { mock, run, minutes: paper.minutes };
      const course = run.course;
      payload = normalizePayload({
        topic: mock.title + ' · ' + paper.name,
        subject: course.subject, examBoard: course.exam_board, examType: course.exam_type,
        specification: getSavedSpecLabel(course), sourceMaterial: run.source,
        questions: run.questions, answers: run.answers,
      });
      if (payload.questions.length !== run.questions.length) throw new MockError('Invalid mock questions.', 422);
      // Sealed before every answer had to be real: left unmarked, as a sitting sealed today would be.
      if (findMissingAnswers(payload.questions, payload.answers).length > 0) {
        run.state = 'unanswered';
        await updateMock(adminClient, authData.user.id, mock);
        return NextResponse.json({ success: true });
      }
    } else if (paperId) {
      // Paper mode: the same shape of trust as assignment mode. Questions and
      // curriculum details come from the stored paper, never from the client --
      // which also means the mark scheme the browser was never allowed to see
      // (src/lib/papers/studentSafePaper.ts) does not have to come back from it.
      // Only the transcribed answers are the client's to send, because the
      // student is allowed to correct what the vision model misread.
      adminClient = createAdminClient();

      const paper = await timer.step('paperLoadMs', () => loadOwnedPaper(adminClient!, paperId, authData.user.id));
      if (!paper) return NextResponse.json({ error: 'Paper not found.' }, { status: 404 });
      if (paper.status === 'marked') {
        return NextResponse.json({ error: 'This paper has already been marked.' }, { status: 409 });
      }
      attemptMode = paper.attempt_mode === 'mock' ? 'mock' : 'practice';
      paperMinutes = paper.duration_minutes;

      const paperQuestions = (paper.questions_payload ?? []) as PaperQuestion[];
      // A transcript posted with the request is the corrected one; fall back to
      // what transcription stored if the client sent nothing.
      paperTranscript = coerceTranscript(
        rawBody.transcript ?? paper.transcript_payload,
        paperQuestions.length
      );

      // Nothing was read from the pages at all. Marking this would spend a model
      // call to produce a 0-of-N attempt row that every dashboard average, the
      // parent digest and the planner would then treat as a real sat paper.
      // Refuse before the AI call and before the insert, leaving the paper
      // `ready` so the student can re-photograph it rather than hitting the
      // already-marked 409 above forever.
      if (countAnsweredEntries(paperTranscript) === 0) {
        return NextResponse.json(
          {
            error:
              'We could not read any answers on those pages. Upload clearer photos, or type your answers in before marking.',
          },
          { status: 400 }
        );
      }

      payload = normalizePayload({
        topic: paper.topic,
        subject: paper.subject,
        examBoard: paper.exam_board,
        examType: paper.exam_type,
        specification: paper.specification || '',
        sourceMaterial: paper.source_material || '',
        questions: paperQuestions,
        answers: transcriptToAnswers(paperTranscript, paperQuestions.length),
      });
    } else if (assignmentId) {
      // Assignment mode: questions and curriculum details come from the stored
      // assignment, never from the client, and the graded attempt is persisted
      // here with the service-role client (students have no write access to
      // assignment_attempts). Create the admin client first so a missing
      // service key fails before any AI spend.
      adminClient = createAdminClient();

      // The attempt lookup needs only the assignment id, so it runs alongside the
      // assignment load rather than after the enrolment check; the checks below still
      // answer in the same order (404, then 403, then 409).
      const [{ data: assignmentRow, error: assignmentError }, { data: existingAttempt }] = await Promise.all([
        timer.step('assignmentLoadMs', () =>
          supabase
          .from('assignments')
          .select(
            'id, title, class_id, questions_payload, source_material, allow_reattempts, topic_id, subtopic_id, learning_objective_id, classes ( specifications ( name, tier, subjects ( name, exam_boards ( name, qualifications ( name ) ) ) ) )'
          )
          .eq('id', assignmentId)
          .maybeSingle()
        ),
        timer.step('existingAttemptMs', () =>
          supabase
            .from('assignment_attempts')
            .select('status, ai_feedback')
            .eq('assignment_id', assignmentId)
            .eq('student_id', authData.user.id)
            .maybeSingle()
        ),
      ]);
      if (assignmentError || !assignmentRow) {
        return NextResponse.json({ error: 'Assignment not found.' }, { status: 404 });
      }
      const assignment = assignmentRow as unknown as AssignmentJoinRow;

      const { data: enrollment } = await timer.step('enrolmentCheckMs', () =>
        supabase
          .from('class_students')
          .select('id')
          .eq('class_id', assignment.class_id)
          .eq('student_id', authData.user.id)
          .eq('status', 'active')
          .maybeSingle()
      );
      if (!enrollment) {
        return NextResponse.json({ error: 'You are not enrolled in this class.' }, { status: 403 });
      }

      if (existingAttempt?.status === 'completed' && !assignment.allow_reattempts) {
        return NextResponse.json(
          { error: 'This assignment has already been submitted.', report: existingAttempt.ai_feedback },
          { status: 409 }
        );
      }

      spineCurriculum = {
        topicId: assignment.topic_id,
        subtopicId: assignment.subtopic_id,
        learningObjectiveId: assignment.learning_objective_id,
      };

      const spec = assignment.classes?.specifications;
      const subjectChain = spec?.subjects;
      payload = normalizePayload({
        topic: assignment.title,
        subject: subjectChain?.name,
        examBoard: subjectChain?.exam_boards?.name,
        examType: subjectChain?.exam_boards?.qualifications?.name,
        specification: buildSpecString(spec?.name ?? '', spec?.tier ?? '', ''),
        sourceMaterial: assignment.source_material || '',
        questions: assignment.questions_payload,
        answers: rawBody.answers,
      });
    } else {
      payload = normalizePayload(rawBody);
    }

    if (!payload.topic) return NextResponse.json({ error: 'Topic is required.' }, { status: 400 });
    if (!payload.examBoard || !SUPPORTED_EXAM_BOARDS.includes(payload.examBoard)) {
      return NextResponse.json({ error: `Exam board must be one of: ${SUPPORTED_EXAM_BOARDS_LABEL}.` }, { status: 400 });
    }
    if (!payload.examType || !SUPPORTED_EXAM_TYPES.includes(payload.examType)) {
      return NextResponse.json({ error: `Qualification must be one of: ${SUPPORTED_EXAM_TYPES_LABEL}.` }, { status: 400 });
    }
    if (!payload.subject || !SUPPORTED_SUBJECTS.includes(payload.subject as SupportedSubject)) {
      return NextResponse.json(
        { error: `Subject must be one of: ${SUPPORTED_SUBJECTS.join(', ')}.` },
        { status: 400 }
      );
    }
    if (payload.questions.length === 0) {
      return NextResponse.json({ error: 'No valid questions were submitted for marking.' }, { status: 400 });
    }
    // Nothing is marked while any question is blank or has an answer that is no attempt
    // ("idk", keyboard mash), in every mode. Every page refuses to submit one; this is
    // the backstop, and it runs before the rate limit so a refusal costs nothing.
    const missing = findMissingAnswers(payload.questions, payload.answers);
    if (missing.length > 0) {
      return NextResponse.json({ error: missingAnswerMessage(missing) }, { status: 400 });
    }

    const { allowed } = await timer.step('rateLimitMs', () => checkAiRateLimit(supabase, 'markAnswers'));
    if (!allowed) return NextResponse.json({ error: 'Daily AI usage limit reached. Try again tomorrow.' }, { status: 429 });
    const config = getAIConfig();
    const missingKeyError = getMissingHostedKeyError(config);
    if (missingKeyError) {
      return NextResponse.json({ error: missingKeyError }, { status: 500 });
    }

    // Nor is anything marked while an answer has nothing to do with its question. A mock's
    // answers were checked when it was submitted (api/mocks), while they could still be changed.
    const irrelevant = timed
      ? []
      : await timer.step('relevanceMs', () => findIrrelevantAnswers(payload.questions, payload.answers));
    if (irrelevant.length > 0) {
      return NextResponse.json({ error: irrelevantAnswerMessage(irrelevant), irrelevant }, { status: 422 });
    }

    // Every question type in DETERMINISTIC_QUESTION_TYPES is marked by code, so
    // an all-MCQ attempt has nothing to ask a model about -- and asking anyway
    // cost a full round trip for a report that normalizeMarkedAnswers discards.
    const needsModel = payload.questions.some(
      (question) => !DETERMINISTIC_QUESTION_TYPES.has(question.questionType)
    );
    let aiReport = needsModel ? await aiMarkInGroups(payload, timer) : null;
    if (aiReport) {
      const skipped = findSkippedQuestions(aiReport, payload.questions, payload.answers);
      if (skipped.size > 0) {
        const retry = await aiMarkAnswers(payload, timer, skipped);
        aiReport = mergeMarkingReports(aiReport, retry, payload.questions, skipped);
        // Still missing after a retry: refuse rather than record a 0 for an
        // answer nobody marked. Nothing has been persisted yet, so the student
        // can simply resubmit.
        if (findSkippedQuestions(aiReport, payload.questions, payload.answers).size > 0) {
          return NextResponse.json(
            { error: 'Marking could not be completed for every answer. Please submit again.' },
            { status: 502 }
          );
        }
      }
    }
    const report = buildFinalReport(aiReport, payload);

    if (assignmentId && adminClient) {
      const { error: saveError } = await timer.step('attemptSaveMs', () =>
        adminClient!.from('assignment_attempts').upsert(
        {
          assignment_id: assignmentId,
          student_id: authData.user.id,
          completed_at: new Date().toISOString(),
          answers_payload: payload.answers,
          score: report.totalMarksAwarded,
          percentage: report.percentage,
          predicted_grade: report.predictedGrade,
          ai_feedback: report,
          status: 'completed',
        },
        { onConflict: 'assignment_id,student_id' }
        )
      );
      if (saveError) {
        console.error('[mark-answers] Failed to save assignment attempt', saveError);
        // Don't return the report: nothing was persisted, so the student
        // should resubmit (the upsert is idempotent).
        return NextResponse.json(
          { error: 'Marking succeeded but saving your attempt failed. Please resubmit.' },
          { status: 500 }
        );
      }
    }

    if ((paperId || timed) && adminClient) {
      // Unlike a typed attempt -- which the browser inserts itself after
      // marking returns -- a paper attempt is persisted here, so the row cannot
      // disappear because a phone locked on the walk back from the printer.
      const weaknessTags = report.markedAnswers.flatMap((answer) => answer.weaknessTags ?? []);
      const { data: attemptRow, error: saveError } = await adminClient
        .from('exam_practice_attempts')
        .insert({
          ...(timed ? {
            id: timed.run.attemptId, duration_minutes: timed.minutes, time_taken_seconds: timed.run.seconds,
          } : paperMinutes ? { duration_minutes: paperMinutes } : {}),
          user_id: authData.user.id,
          subject: payload.subject,
          exam_board: payload.examBoard,
          exam_type: payload.examType,
          topic: payload.topic,
          total_marks_awarded: Math.round(report.totalMarksAwarded),
          total_available_marks: Math.round(report.totalAvailableMarks),
          percentage: Math.round(report.percentage),
          predicted_grade: report.predictedGrade,
          weakness_tags: weaknessTags,
          weakness_analysis: report.weaknessAnalysis,
          questions_payload: timed?.run.questions ?? payload.questions,
          answers_payload: payload.answers,
          marking_report: report,
          attempt_mode: attemptMode,
          answer_medium: timed ? 'typed' : 'paper',
        })
        .select('id')
        .maybeSingle();

      if (timed && saveError?.code === '23505') {
        // A concurrent submit or a retry after the result write. Reuse the
        // first report and do not issue duplicate mastery events or XP.
        const prior = await adminClient.from('exam_practice_attempts').select('marking_report')
          .eq('id', timed.run.attemptId).eq('user_id', authData.user.id).single();
        if (prior.error) throw prior.error;
        timed.run.state = 'marked';
        timed.run.report = prior.data.marking_report;
        await updateMock(adminClient, authData.user.id, timed.mock);
        return NextResponse.json({ success: true, report: timed.run.report });
      }
      if (saveError || !attemptRow) {
        console.error('[mark-answers] Failed to save paper attempt', saveError);
        return NextResponse.json(
          { error: 'Marking succeeded but saving your attempt failed. Please resubmit.' },
          { status: 500 }
        );
      }

      if (timed) {
        timed.run.state = 'marked';
        timed.run.report = report;
        await updateMock(adminClient, authData.user.id, timed.mock);
      } else {
        const { error: paperError } = await adminClient
          .from('printed_papers')
          .update({
            status: 'marked',
            attempt_id: attemptRow.id,
            transcript_payload: paperTranscript,
            updated_at: new Date().toISOString(),
          })
          .eq('id', paperId);
        if (paperError) console.error('[mark-answers] Failed to close paper', paperError);
      }

      paperAttemptId = attemptRow.id as string;
    }

    // Dual-write to the Learning Spine: resolve each marked question onto a
    // curriculum subtopic and log it as evidence. Deferred with after() because
    // it makes a classification model call -- the student's marking must not
    // wait on it, and a dropped event is recoverable by replaying the log.
    //
    // Self-practice has no assignment row to persist, so no admin client exists
    // yet; create one here, where a missing service key costs only the spine
    // write rather than the whole marking response.
    const spineClient = adminClient ?? tryCreateAdminClient();
    if (spineClient) {
      const userId = authData.user.id;
      // Captured after the validation guards above, which TypeScript cannot
      // narrow through the closure.
      const { subject, examBoard, examType, topic } = payload;
      after(() =>
        recordMarkingEvidence(spineClient, userId, {
          subject,
          examBoard: examBoard ?? '',
          examType: examType ?? '',
          topic,
          // A scanned paper is discounted against a typed attempt (1.0 vs 1.2)
          // because transcription can misread it, not because writing it by
          // hand made it weaker evidence -- which is why a scanned mock is
          // discounted too rather than keeping the mock weighting.
          source: paperId
            ? 'homework_scan'
            : assignmentId
              ? 'assignment'
              : attemptMode === 'mock'
                ? 'mock'
                : 'exam_practice',
          sourceId: timed?.run.attemptId || paperId || assignmentId || null,
          curriculum: spineCurriculum,
          questions: payload.questions,
          markedAnswers: report.markedAnswers,
        })
      );
    }

    // Paid from the marks computed above, never from the request. Self-practice
    // has no row yet to key on, so it is bounded by the AI rate limit and the
    // XP daily cap instead; papers and assignments are paid once.
    const xp = await awardXp(spineClient, authData.user.id, {
      source: paperId ? 'homework_scan' : assignmentId ? 'assignment' : attemptMode === 'mock' ? 'mock' : 'exam_practice',
      score: report.totalAvailableMarks > 0 ? report.totalMarksAwarded / report.totalAvailableMarks : 0,
      marksAvailable: report.totalAvailableMarks,
      awardKey: timed ? `mock:${timed.run.attemptId}` : paperId ? `paper:${paperId}` : assignmentId ? `assignment:${assignmentId}` : null,
    });

    timer.done({
      mode: paperId ? 'paper' : assignmentId ? 'assignment' : 'practice',
      questions: payload.questions.length,
      modelMarked: payload.questions.filter((q) => !DETERMINISTIC_QUESTION_TYPES.has(q.questionType)).length,
      model: needsModel ? config.model : 'none',
    });

    return NextResponse.json({
      success: true,
      report,
      // Paper attempts are persisted here rather than by the browser, so the
      // client needs the row id back to link to the marked attempt.
      ...(paperAttemptId ? { attemptId: paperAttemptId } : {}),
      xp,
    });
  } catch (err) {
    if (err instanceof MockError) return NextResponse.json({ error: err.message }, { status: err.status });
    const message = err instanceof Error ? err.message : 'Failed to mark answers.';
    timer.done({ failed: true, error: message.slice(0, 200) });
    console.error('[mark-answers] failed', err);
    return NextResponse.json({ error: 'Failed to mark answers. Please try again.' }, { status: 500 });
  }
}

