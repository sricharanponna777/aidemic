import { NextResponse } from 'next/server';
import { readExamBody } from '@/lib/ai/readExamBody';
import { createClient } from '@/lib/supabase-server';
import { getSessionUser } from '@/lib/sessionUser';
import { getOrSetCache } from '@/lib/redis';
import { OPENAI_DEFAULT_BASE_URL, buildAIHeaders, getAIConfig, getMissingHostedKeyError } from '@/lib/ai/config';
import { checkAiRateLimit } from '@/lib/ai/rateLimit';
import { createStageTimer, type StageTimer } from '@/lib/ai/timing';
import { dropCrossPartRepeats, evenParts, partInstruction, partSize, shareTopics } from '@/lib/ai/parts';
import {
  extractFromResponsesBody,
  extractJsonWithCoercer,
  tryExtractWithCoercer,
  type ChatCompletionsResponseBody,
  type OpenAIResponseBody,
} from '@/lib/ai/json';
import { getMajorTopicsForQualification, getQualificationTopicError } from '@/lib/ai/majorTopics';
import { normalizeMathNotation } from '@/lib/ai/math';
import { cleanText, dedupe, extractFigureUrls, isChartPlottingTopic, isDataAnalysisObjective, isDiagramCompletionTopic, safe, sanitizeFigureUrl, txt } from '@/lib/ai/text';
import { normalizePlotSpec, PLOT_SPEC_JSON_SCHEMA } from '@/lib/ai/plotSpec';
import { DIAGRAM_SPEC_JSON_SCHEMA } from '@/lib/ai/diagramSpec';
import { buildDiagramTemplateCatalog, DIAGRAM_TEMPLATE_JSON_SCHEMA, normalizeDiagramTemplateSelection, resolveDiagramSpec } from '@/lib/ai/diagramTemplate';
import { getTopicRelevanceError } from '@/lib/ai/topicRelevance';
import { buildCourseSection, promptSection } from '@/lib/ai/courseContext';
import { getExamBoardLabel, getExamTypeLabel, isUkQualification } from '@/lib/ai/qualifications';
import {
  clampCount,
  normalizeBoard,
  normalizeExamType,
  SUPPORTED_EXAM_BOARDS,
  SUPPORTED_EXAM_BOARDS_LABEL,
  SUPPORTED_EXAM_TYPES,
  SUPPORTED_EXAM_TYPES_LABEL,
  SUPPORTED_SUBJECTS,
  type SupportedSubject,
} from '@/lib/ai/validation';
import { courseFacts, describeQuestion, METADATA_FIELDS, METADATA_RULES, METADATA_SCHEMA } from '@/lib/ai/describeQuestion';
import { objectiveMix, objectiveRules, planLabel, spreadObjectives, type ObjectiveMix } from '@/lib/ai/objectives';
import type { DiagramSpec, DiagramTemplateSelection, PlotSpec, QuestionMetadata } from '@/types';
import { isLanguageSubject } from '@/lib/curriculum/languages';

type QuestionType = 'open' | 'mcq' | 'plot' | 'diagram';
type CorrectOption = '' | 'A' | 'B' | 'C' | 'D';

export interface GenerateQuestionsPayload {
  topic?: string;
  subtopic?: string;
  learningObjective?: string;
  paper?: string;
  subject?: string;
  prompt?: string;
  examBoard?: string;
  examType?: string;
  specification?: string;
  figureUrl?: string;
  questionCount?: number;
  allowMcq?: boolean;
  allowCalculation?: boolean;
  allowPlot?: boolean;
  allowDiagram?: boolean;
  useOnlineResources?: boolean;
  /** With no topic: the course's topics, shuffled, for the set to mix (one per question). */
  topicPool?: string[];
}

export type ExamQuestion = {
  questionType: QuestionType;
  question: string;
  marks: number;
  commandWord: string;
  isCalculation: boolean;
  options: string[];
  correctOption: CorrectOption;
  markScheme: string[];
  modelAnswer: string;
  skillsAssessed: string[];
  figureUrl?: string;
  sourceTitle: string;
  sourceUrl: string;
  plotSpec: PlotSpec | null;
  diagramSpec: DiagramSpec | null;
  diagramTemplate: DiagramTemplateSelection | null;
  metadata?: QuestionMetadata;
};

type SourceReference = {
  title: string;
  url: string;
};

type GeneratedExamQuestions = {
  questions: ExamQuestion[];
  sourceMaterial?: string;
};

type AIQuestionResult = {
  generated: GeneratedExamQuestions;
  usedOnlineResources: boolean;
  onlineLookupFailed: boolean;
  onlineLookupReason: string;
};

const MIN_QUESTIONS = 1;
const MAX_QUESTIONS = 20;
const MIN_MARK_VALUE = 1;
// An Edexcel A-Level language essay carries 50 (src/lib/mocks/languagePapers.ts).
const MAX_MARK_VALUE = 50;
/**
 * Output budget for one generation call. A plain question takes ~300 tokens; plot and
 * diagram specs and long mark schemes take more, and source material shares the budget.
 * The fixed 6,000 this replaces fitted 19 questions and cut off 20 -- the UI maximum --
 * every time: 2 of 2 such jobs in production failed after ~85 s. It stays the floor, so
 * a small batch (a mock's five, an English Language paper with its extracts) gets no
 * less room than before.
 *
 * REASONING_ALLOWANCE goes on top. A thinking model spends part of the cap on reasoning
 * before it writes any JSON -- OpenRouter's max_tokens covers both -- and the production
 * model thinks on every request: a mock batch at the old 6,000 stopped at its limit after
 * 3,701 characters of JSON, about a thousand tokens (21 December 2026). A cap is not a
 * charge, so the allowance costs nothing when the model thinks less.
 */
const REASONING_ALLOWANCE = 8_000;
/**
 * `plannedMarks` -- a mock batch's marks, which a free-form set does not fix -- grows both parts,
 * since long answers take longer to reason about and to write: five 9-mark AQA GCSE Maths
 * questions used up to 10,698 tokens, 4,568 of them reply and 6,130 reasoning (21 December 2026),
 * and a mock paper may now carry 1.5 times the course's largest real paper.
 */
export const generationTokenBudget = (questionCount: number, plannedMarks = 0) =>
  Math.min(16_000, Math.max(6_000, 1_500 + 600 * Math.max(1, questionCount), 1_500 + 150 * plannedMarks)) +
  Math.max(REASONING_ALLOWANCE, 200 * plannedMarks);

/** The provider stopped at the output limit: the JSON is incomplete, and resending the
 *  same request would only stop at the same place. */
class GenerationTruncatedError extends Error {
  constructor() {
    super('The AI response was cut off at its output limit.');
  }
}
/** The requested count is a target: normalisation discards malformed items and
 *  dedup drops repeats, so short sets are backfilled for up to this many rounds. */
const MAX_BACKFILL_ROUNDS = 3;
const MAX_AI_RESPONSE_LOG_TEXT = 12000;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['questions', 'sourceMaterial'],
  properties: {
    sourceMaterial: { type: 'string' },
    questions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: [
          'questionType',
          'question',
          'marks',
          'commandWord',
          'isCalculation',
          'options',
          'correctOption',
          'markScheme',
          'modelAnswer',
          'skillsAssessed',
          'figureUrl',
          'sourceTitle',
          'sourceUrl',
          'plotSpec',
          'diagramSpec',
          'diagramTemplate',
          ...METADATA_FIELDS,
        ],
        properties: {
          questionType: { type: 'string', enum: ['open', 'mcq', 'plot', 'diagram'] },
          question: { type: 'string' },
          marks: { type: 'number' },
          commandWord: { type: 'string' },
          isCalculation: { type: 'boolean' },
          options: {
            type: 'array',
            items: { type: 'string' },
          },
          correctOption: { type: 'string', enum: ['', 'A', 'B', 'C', 'D'] },
          markScheme: {
            type: 'array',
            items: { type: 'string' },
          },
          modelAnswer: { type: 'string' },
          skillsAssessed: {
            type: 'array',
            items: { type: 'string' },
          },
          figureUrl: { type: 'string' },
          sourceTitle: { type: 'string' },
          sourceUrl: { type: 'string' },
          plotSpec: PLOT_SPEC_JSON_SCHEMA,
          diagramSpec: DIAGRAM_SPEC_JSON_SCHEMA,
          diagramTemplate: DIAGRAM_TEMPLATE_JSON_SCHEMA,
          ...METADATA_SCHEMA,
        },
      },
    },
  },
};

const clampQuestions = (n?: number) => clampCount(n, MIN_QUESTIONS, MAX_QUESTIONS, 6);

const DIFFICULTY_MIN_ATTEMPTS = 2;
const DIFFICULTY_LOOKBACK = 5;
const FOUNDATIONAL_THRESHOLD = 45;
const STRETCH_THRESHOLD = 80;

/** Looks back at the student's recent exam_practice_attempts on this subject/topic and, when
 * there's enough signal, returns a prompt note nudging question difficulty up or down to match
 * recent performance. Returns '' when there isn't enough data or performance is mid-range. */
async function getDifficultyNote(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  payload: ReturnType<typeof normalizePayload>
): Promise<string> {
  let query = supabase
    .from('exam_practice_attempts')
    .select('percentage')
    .eq('user_id', userId)
    .eq('subject', payload.subject)
    .order('created_at', { ascending: false })
    .limit(DIFFICULTY_LOOKBACK);

  if (payload.topic) {
    // A case-insensitive equality: '%' and '_' in a topic are literal characters, not wildcards.
    query = query.ilike('topic', payload.topic.replace(/[\\%_]/g, (char) => `\\${char}`));
  }

  const { data, error } = await query;
  if (error || !data) return '';

  const percentages = (data as { percentage: number | null }[])
    .map((row) => Number(row.percentage))
    .filter((value) => Number.isFinite(value));
  if (percentages.length < DIFFICULTY_MIN_ATTEMPTS) return '';

  const avg = Math.round(percentages.reduce((sum, value) => sum + value, 0) / percentages.length);
  const scope = payload.topic ? 'topic' : 'subject';

  if (avg <= FOUNDATIONAL_THRESHOLD) {
    return `Student context: this student has averaged ${avg}% over their last ${percentages.length} attempts on this ${scope}. Scaffold slightly: favour clearer command words, avoid stacking multiple difficult skills in one question, and include at least one more accessible question.`;
  }
  if (avg >= STRETCH_THRESHOLD) {
    return `Student context: this student has averaged ${avg}% over their last ${percentages.length} attempts on this ${scope}. Raise the ceiling: include at least one higher-order/stretch question (e.g. evaluate, synthesise across sub-topics, multi-step reasoning) so they remain appropriately challenged.`;
  }
  return '';
}

const parseMarkValue = (value: unknown) => {
  const numberValue =
    typeof value === 'string'
      ? Number(value.match(/\d+/)?.[0] || Number.NaN)
      : Number(value);
  if (!Number.isFinite(numberValue)) return null;
  const integerValue = Math.floor(numberValue);
  if (integerValue < MIN_MARK_VALUE || integerValue > MAX_MARK_VALUE) return null;
  return integerValue;
};

const readString = (record: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value;
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  }
  return '';
};

const readUnknown = (record: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    if (record[key] !== undefined && record[key] !== null) return record[key];
  }
  return undefined;
};

const coerceGeneratedQuestions = (value: unknown): GeneratedExamQuestions | null => {
  if (!value || typeof value !== 'object') return null;
  if (Array.isArray(value)) {
    return { questions: value as ExamQuestion[] };
  }
  const direct = value as { questions?: unknown; question?: unknown };
  const sourceMaterial = typeof (value as { sourceMaterial?: unknown }).sourceMaterial === 'string'
    ? (value as { sourceMaterial: string }).sourceMaterial
    : '';
  if (Array.isArray(direct.questions)) {
    return { questions: direct.questions as ExamQuestion[], sourceMaterial };
  }
  if (direct.question && typeof direct.question === 'object') {
    return { questions: [direct.question as ExamQuestion], sourceMaterial };
  }
  const nestedCandidates = Object.values(value as Record<string, unknown>);
  for (const candidate of nestedCandidates) {
    if (candidate && typeof candidate === 'object') {
      if (Array.isArray(candidate)) {
        return { questions: candidate as ExamQuestion[] };
      }
      const nested = candidate as { questions?: unknown; sourceMaterial?: unknown };
      if (Array.isArray(nested.questions)) {
        return {
          questions: nested.questions as ExamQuestion[],
          sourceMaterial: typeof nested.sourceMaterial === 'string' ? nested.sourceMaterial : sourceMaterial,
        };
      }
    }
  }
  return null;
};

const extractJson = (rawText: string): GeneratedExamQuestions | null =>
  extractJsonWithCoercer(rawText, coerceGeneratedQuestions);

const tryExtractFromUnknown = (value: unknown): GeneratedExamQuestions | null => {
  return tryExtractWithCoercer(value, coerceGeneratedQuestions, extractJson);
};

const extractQuestionsFromResponsesBody = (body: OpenAIResponseBody): GeneratedExamQuestions | null => {
  return extractFromResponsesBody(body, coerceGeneratedQuestions, extractJson);
};

/** Set on a request that writes one slice of a larger set alongside the others (aiGenerateInParts). */
type QuestionSetPart = { index: number; of: number; total: number };

const normalizePayload = (raw: GenerateQuestionsPayload, assignedMarks = false) => {
  const topic = txt(raw.topic || '', 200);
  const subtopic = txt(raw.subtopic || '', 200);
  const learningObjective = txt(raw.learningObjective || '', 300);
  const subject = txt(typeof raw.subject === 'string' ? raw.subject.toLowerCase() : '', 60);
  const requestedAllowPlot = raw.allowPlot !== false;
  const requestedAllowDiagram = raw.allowDiagram === true;

  return {
    topic,
    subtopic,
    learningObjective,
    paper: txt(raw.paper || '', 30),
    subject,
    prompt: txt(raw.prompt || '', 2000),
    assignedMarks,
    examBoard: normalizeBoard(raw.examBoard),
    examType: normalizeExamType(raw.examType),
    specification: txt(raw.specification || '', 280),
    figureUrl: sanitizeFigureUrl(raw.figureUrl || ''),
    questionCount: clampQuestions(raw.questionCount),
    allowMcq: raw.allowMcq !== false,
    allowCalculation: Boolean(raw.allowCalculation),
    // Gated server-side: the client flag is a request, not authority — only relevant
    // subject/topic/subtopic/learningObjective combinations may ever request plot questions.
    allowPlot: requestedAllowPlot && isChartPlottingTopic(subject, topic, subtopic, learningObjective),
    // Same server-side gate posture for interactive diagram-completion questions (sciences only).
    allowDiagram: requestedAllowDiagram && isDiagramCompletionTopic(subject, topic, subtopic, learningObjective),
    useOnlineResources: raw.useOnlineResources !== false,
    // Used in the order given: the caller shuffles it, so a repeat request mixes differently.
    topicPool:
      !topic && Array.isArray(raw.topicPool)
        ? dedupe(raw.topicPool.filter((name): name is string => typeof name === 'string').map((name) => txt(name, 200))).slice(0, 80)
        : [],
    part: null as QuestionSetPart | null,
    /** A mock batch's total marks, set from the server's plan; 0 for a free-form set. */
    plannedMarks: 0,
    /** A section of a real English paper, whose own format (and texts) the mock supplies. */
    ownFormat: false,
    // The course's assessment objective weighting, and with no fixed marks the objective of each question.
    objectiveMix: null as ObjectiveMix | null,
    objectives: [] as string[],
  };
};

/**
 * The topics of each of several requests written for one set, `sizes` questions each: for a
 * set that mixes its topicPool, each request's own (shareTopics); otherwise none.
 */
/** "AO2" for each of `count` questions, in the course's balance. */
const objectiveNames = (count: number, mix: ObjectiveMix) => spreadObjectives(count, mix.weights).map((i) => `AO${i + 1}`);

const splitTopicPool = (payload: ReturnType<typeof normalizePayload>, sizes: number[]) =>
  payload.topicPool.length > 0 ? shareTopics(payload.topicPool, sizes, !payload.paper) : sizes.map(() => []);

/** Each request's share of the set's objectives, when a set is written over requests of `sizes` questions. */
const splitObjectives = (payload: ReturnType<typeof normalizePayload>, sizes: number[]) => {
  let at = 0;
  return sizes.map((size) => payload.objectives.slice(at, (at += size)));
};

/** What a request with no topic is told when it mixes the course's topics. */
const mixedTopicsInstruction = (payload: ReturnType<typeof normalizePayload>) => {
  const list = (topics: string[]) => topics.map((name, i) => `${i + 1}. ${name}`).join('\n');
  if (payload.paper) {
    return (
      `No specific topic given, so mix topics from across ${payload.paper}. Write each question on a different topic ` +
      `from this list, taking them in order and skipping any not assessed on ${payload.paper}; go round the list again ` +
      `only if it runs out:\n${list(payload.topicPool)}`
    );
  }
  const [topics] = shareTopics(payload.topicPool, [payload.questionCount], true);
  return (
    `No specific topic given, so the set mixes topics from across the course. Write question N on topic N of this list, ` +
    `in this order` +
    (payload.questionCount > payload.topicPool.length ? ', and give a topic listed twice a question on a different part of it each time' : '') +
    `:\n${list(topics)}`
  );
};

/** How many plot (or diagram) questions buildPrompt mandates in a request for `count`. */
const mandatedVisualCount = (count: number) => Math.max(1, Math.min(2, Math.round(count * 0.2)));

const textFromUnknown = (value: unknown) => {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (!value || typeof value !== 'object') return '';

  const record = value as Record<string, unknown>;
  return readString(record, [
    'text',
    'content',
    'point',
    'criterion',
    'description',
    'answer',
    'option',
    'value',
    'label',
    'title',
  ]);
};

const normalizeStringList = (value: unknown, subject: string, maxItems: number, maxLength: number) => {
  const values =
    Array.isArray(value)
      ? value
      : typeof value === 'string'
        ? value.split(/\n+|(?:^|\s)(?=\d+\.\s)/).filter(Boolean)
        : value && typeof value === 'object'
          ? Object.values(value as Record<string, unknown>)
        : [];

  return values
    .map((item) => normalizeMathNotation(safe(textFromUnknown(item)), subject))
    .map((item) => txt(item, maxLength))
    .filter(Boolean)
    .slice(0, maxItems);
};

const normalizeOptions = (value: unknown, subject: string, record?: Record<string, unknown>) => {
  const optionRecordValues = record
    ? ['optionA', 'optionB', 'optionC', 'optionD', 'A', 'B', 'C', 'D'].map((key) => record[key]).filter((item) => item !== undefined)
    : [];
  const values = Array.isArray(value)
    ? value
    : value && typeof value === 'object'
      ? Object.values(value as Record<string, unknown>)
      : optionRecordValues;
  if (!Array.isArray(values)) return [];

  const options = values
    .map((item) => txt(normalizeMathNotation(safe(textFromUnknown(item)), subject), 260))
    .map((item) => item.replace(/^[A-D][).\s:-]+/i, '').trim())
    .filter(Boolean)
    .slice(0, 4);
  const unique = new Set(options.map((option) => option.toLowerCase()));
  return unique.size === options.length ? options : [];
};

const inferCommandWord = (question: string, fallback: string) => {
  if (fallback) return fallback;
  const firstWord = question.match(/[A-Za-z]+/)?.[0] || '';
  return firstWord || 'Answer';
};

const normalizeQuestionType = (
  value: unknown,
  allowMcq: boolean,
  allowPlot: boolean,
  allowDiagram: boolean,
  options: string[],
  answerLike: unknown,
  hasDiagramTemplate: boolean
): QuestionType => {
  const cleaned = String(value || '').toLowerCase();
  if (allowDiagram && (hasDiagramTemplate || /\bdiagram\b/.test(cleaned))) return 'diagram';
  if (allowPlot && /\bplot\b/.test(cleaned)) return 'plot';
  if (allowMcq && /\b(mcq|multiple[-\s]?choice|multiple_choice|choice)\b/.test(cleaned)) return 'mcq';
  if (allowMcq && options.length >= 3 && options.length <= 4 && normalizeCorrectOption(answerLike, options)) return 'mcq';
  return 'open';
};

const normalizeCorrectOption = (value: unknown, options: string[] = []) => {
  const text = String(value || '').trim().toUpperCase();
  const direct = text.match(/^[A-D]$/)?.[0];
  if (direct) return direct as CorrectOption;
  const embedded = text.match(/\b([A-D])\b/)?.[1];
  if (embedded) return embedded as CorrectOption;

  const normalizedText = text.toLowerCase();
  const optionIndex = options.findIndex((option) => option.toLowerCase() === normalizedText);
  return (optionIndex >= 0 ? ['A', 'B', 'C', 'D'][optionIndex] : '') as CorrectOption;
};

const inferMarks = (record: Record<string, unknown>, questionText: string, questionType: QuestionType) => {
  const parsed = parseMarkValue(readUnknown(record, ['marks', 'mark', 'markValue', 'mark_value', 'maxMarks', 'max_marks', 'totalMarks', 'total_marks', 'points', 'score']));
  if (parsed !== null) return parsed;
  if (questionType === 'mcq') return 1;

  const text = `${questionText} ${readString(record, ['commandWord', 'command_word', 'command'])}`.toLowerCase();
  if (/\b(evaluate|assess|justify|discuss|to what extent|recommend)\b/.test(text)) return 9;
  if (/\b(analyse|analyze|explain why|compare)\b/.test(text)) return 6;
  if (/\b(explain|describe)\b/.test(text)) return 4;
  if (/\b(state|identify|give|name|define|list)\b/.test(text)) return 2;
  return 4;
};

const getQuestionFingerprint = (question: ExamQuestion) => `${question.marks}:${question.question.toLowerCase()}`;

const getSourceMaterialFromRawItem = (value: unknown, payload: ReturnType<typeof normalizePayload>) => {
  // Only the AQA fixed papers ask for a separate Source A/B extract. Applying this to any
  // other course silently eats returned questions that merely mention a source.
  if (!usesAqaEnglishLanguagePapers(payload) || !value || typeof value !== 'object') return '';
  const record = value as Record<string, unknown>;
  const sourceText = readString(record, [
    'sourceMaterial',
    'source_material',
    'source',
    'extract',
    'sourceA',
    'source_a',
    'sourceB',
    'source_b',
    'text',
    'content',
  ]);
  if (!sourceText || !/\bSource\s+[AB]\b/i.test(sourceText)) return '';

  const hasQuestionShape =
    readString(record, ['question', 'questionText', 'question_text', 'prompt']).trim().length > 0 ||
    readUnknown(record, ['marks', 'mark', 'maxMarks', 'questionType', 'question_type']) !== undefined;

  return hasQuestionShape ? '' : txt(normalizeMathNotation(safe(sourceText), payload.subject), 12000);
};

const normalizeQuestion = (
  question: ExamQuestion,
  payload: ReturnType<typeof normalizePayload>,
  figureUrls: string[]
): ExamQuestion | null => {
  if (!question || typeof question !== 'object') return null;
  const record = question as unknown as Record<string, unknown>;
  const rawQuestion = readString(record, ['question', 'questionText', 'question_text', 'prompt', 'text']);
  const questionText = normalizeMathNotation(safe(rawQuestion.replace(/^question\s*[:\-]\s*/i, '')), payload.subject);
  const rawAnswer = readString(record, ['modelAnswer', 'model_answer', 'answer', 'correctAnswer', 'correct_answer', 'explanation', 'rationale']);
  const tentativeOptions = normalizeOptions(readUnknown(record, ['options', 'choices', 'answers']), payload.subject, record);
  const answerLike = readUnknown(record, ['correctOption', 'correct_option', 'answer', 'correctAnswer', 'correct_answer']);
  const diagramTemplateSelection = payload.allowDiagram
    ? normalizeDiagramTemplateSelection(readUnknown(record, ['diagramTemplate', 'diagram_template']))
    : null;
  const hasDiagramTemplate = Boolean(diagramTemplateSelection?.templateId);
  const questionType = normalizeQuestionType(
    readUnknown(record, ['questionType', 'question_type', 'type', 'format']),
    payload.allowMcq,
    payload.allowPlot,
    payload.allowDiagram,
    tentativeOptions,
    answerLike,
    hasDiagramTemplate
  );
  const plotSpec = questionType === 'plot' ? normalizePlotSpec(readUnknown(record, ['plotSpec', 'plot_spec'])) : null;
  const diagramSpec =
    questionType === 'diagram' ? resolveDiagramSpec(readUnknown(record, ['diagramSpec', 'diagram_spec']), diagramTemplateSelection) : null;
  const diagramTemplate = questionType === 'diagram' && hasDiagramTemplate && diagramSpec ? diagramTemplateSelection : null;
  const marks = inferMarks(record, questionText, questionType);
  const markScheme = normalizeStringList(
    readUnknown(record, ['markScheme', 'mark_scheme', 'markingPoints', 'marking_points', 'markSchemePoints', 'mark_scheme_points']),
    payload.subject,
    10,
    320
  );
  const skillsAssessed = normalizeStringList(
    readUnknown(record, ['skillsAssessed', 'skills_assessed', 'skills', 'assessmentObjectives', 'assessment_objectives']),
    payload.subject,
    6,
    80
  );
  const options = questionType === 'mcq' ? tentativeOptions : [];
  const correctOption = normalizeCorrectOption(answerLike, options);
  const correctOptionIndex = ['A', 'B', 'C', 'D'].indexOf(correctOption);
  const correctOptionText = correctOptionIndex >= 0 ? options[correctOptionIndex] : '';
  const answerFromMarkScheme = markScheme.length > 0 ? `A strong answer should include: ${markScheme.join(' ')}` : '';
  const modelAnswer = normalizeMathNotation(
    safe(rawAnswer || (correctOptionText ? `Correct answer: ${correctOption} - ${correctOptionText}` : answerFromMarkScheme)),
    payload.subject
  );
  const isCalculation = Boolean(readUnknown(record, ['isCalculation', 'is_calculation', 'calculation'])) && payload.allowCalculation;
  const repairedMarkScheme =
    markScheme.length > 0
      ? markScheme
      : modelAnswer
        ? questionType === 'mcq'
          ? [`Award ${marks} mark(s) for selecting the correct option.`, modelAnswer]
          : [modelAnswer]
        : [];

  const normalized: ExamQuestion = {
    questionType,
    // A language question prints the text it is on, which can be 300 words of A-Level reading.
    question: txt(questionText, payload.subject === 'english language' ? 9000 : payload.ownFormat || isLanguageSubject(payload.subject) ? 4000 : 2600),
    marks,
    commandWord: txt(safe(inferCommandWord(questionText, readString(record, ['commandWord', 'command_word', 'command']))), 80),
    isCalculation,
    options,
    correctOption: questionType === 'mcq' ? correctOption : '',
    markScheme: repairedMarkScheme,
    modelAnswer: txt(modelAnswer, 1400),
    skillsAssessed: skillsAssessed.length > 0 ? skillsAssessed : ['Exam technique'],
    figureUrl: (() => {
      const candidate = sanitizeFigureUrl(readString(record, ['figureUrl', 'figure_url', 'imageUrl', 'image_url']));
      return candidate && figureUrls.includes(candidate) ? candidate : '';
    })(),
    sourceTitle: cleanText(readString(record, ['sourceTitle', 'source_title', 'source', 'citationTitle', 'citation_title']), 160),
    sourceUrl: sanitizeFigureUrl(readString(record, ['sourceUrl', 'source_url', 'url', 'citationUrl', 'citation_url'])),
    plotSpec,
    diagramSpec,
    diagramTemplate,
  };

  if (!normalized.question || !normalized.commandWord || normalized.markScheme.length === 0 || !normalized.modelAnswer) {
    return null;
  }

  if (normalized.questionType === 'plot' && !normalized.plotSpec) {
    return {
      ...normalized,
      questionType: 'open',
      question: txt(
        `${normalized.question}\n\n(Chart data could not be structured for interactive plotting; describe/sketch the answer instead.)`,
        payload.subject === 'english language' ? 9000 : 2600
      ),
      plotSpec: null,
    };
  }

  if (normalized.questionType === 'diagram' && !normalized.diagramSpec) {
    return {
      ...normalized,
      questionType: 'open',
      question: txt(
        `${normalized.question}\n\n(The diagram could not be structured for interactive completion; describe/sketch the answer instead.)`,
        payload.subject === 'english language' ? 9000 : 2600
      ),
      diagramSpec: null,
      diagramTemplate: null,
    };
  }

  if (normalized.questionType === 'mcq') {
    const validCorrectOptions = ['A', 'B', 'C', 'D'].slice(0, normalized.options.length);
    if (normalized.options.length < 3 || normalized.options.length > 4 || !validCorrectOptions.includes(normalized.correctOption)) {
      const optionText = normalized.options.length > 0
        ? `\n\nOptions referenced by the source question: ${normalized.options.map((option, index) => `${['A', 'B', 'C', 'D'][index]}. ${option}`).join(' ')}`
        : '';
      return {
        ...normalized,
        questionType: 'open',
        question: txt(`${normalized.question}${optionText}`, payload.subject === 'english language' ? 9000 : 900),
        options: [],
        correctOption: '',
        markScheme: normalized.markScheme.length > 0 ? normalized.markScheme : [normalized.modelAnswer],
      };
    }
  }

  return normalized;
};

const referencesFigure = (text: string) => /\b(figure|diagram)\b/i.test(text);

const applyFigureReferences = (questions: ExamQuestion[], figureUrls: string[]) => {
  if (figureUrls.length === 0) return { questions, missingFigureReference: false };

  let pointer = 0;
  const next = questions.map((question) => {
    // Diagram-completion questions already have their own AI-drawn interactive diagramSpec;
    // a figureUrl there is a source-image reference alongside it, not a replacement, so it's
    // only auto-attached when the AI didn't already pick one itself.
    if (!referencesFigure(question.question) || question.figureUrl) return question;
    const figureUrl = figureUrls[Math.min(pointer, figureUrls.length - 1)];
    pointer += 1;
    return { ...question, figureUrl };
  });

  return { questions: next, missingFigureReference: false };
};

/** The fixed-paper English Language flow below reproduces the AQA GCSE papers exactly —
 * a fiction extract as Source A, four 1-mark MCQs, then 8/8/20/40. It is meaningless for
 * any other English Language course, and forcing it on one produces questions that fail
 * normalisation wholesale. The client gates the same way (ai-questions/page.tsx), so this
 * keeps the two ends in agreement. */
const usesAqaEnglishLanguagePapers = (payload: ReturnType<typeof normalizePayload>) =>
  payload.subject === 'english language' && payload.examBoard === 'aqa' && payload.examType === 'gcse';

const getEnglishLanguagePaper = (payload: ReturnType<typeof normalizePayload>) => {
  if (payload.ownFormat || !usesAqaEnglishLanguagePapers(payload)) return null;
  const combined = `${payload.topic} ${payload.prompt} ${payload.specification}`.toLowerCase();
  if (/\bpaper\s*2\b/.test(combined)) return 'paper2';
  return 'paper1';
};

const getEnglishLanguageInstructions = (payload: ReturnType<typeof normalizePayload>) => {
  const paper = getEnglishLanguagePaper(payload);
  if (!paper) return null;

  if (paper === 'paper1') {
    return [
      'AQA GCSE English Language Paper 1 only. Generate exactly 8 questions; ignore requested count.',
      'Create one original fiction extract of 550-750 words. Put the full extract only in top-level sourceMaterial under "Source A". Do not include the extract inside any question. Never reproduce, quote or closely paraphrase real published text, and never attribute it to a real author, publication or work — invent the passage and any attribution.',
      'Questions 1-4: each is questionType="mcq", 1 mark, exactly 3 options A-C, based only on the first paragraph of Source A.',
      'Question 5: open, 8 marks, analyse how language devices in the second paragraph create one named effect.',
      'Question 6: open, 8 marks, analyse how structural devices across the whole extract create one named effect.',
      'Question 7: open, 20 marks, evaluate a two-part student statement about the extract. The statement must invite agreement/disagreement about both language and structure.',
      'Question 8: open, 40 marks, creative writing. Ask the student to write a story whose prompt is vaguely similar to Source A, not a continuation. Mark scheme must split 24 content/organisation and 16 technical accuracy.',
      'For each open reading question, include concise markScheme points and a full-mark modelAnswer. For the writing task, modelAnswer should be a planning outline plus success criteria, not a full story.',
      'Set sourceTitle="AI-created AQA Paper 1 fiction extract" and sourceUrl="".',
    ].join(' ');
  }

  return [
    'AQA GCSE English Language Paper 2 only. Generate exactly 5 questions; ignore requested count.',
    'Create two original linked unseen sources of 350-500 words each: one 20th/21st century non-fiction and one 19th century..... non-fiction with contrasting viewpoints on the same issue. Put both full sources only in top-level sourceMaterial under "Source A" and "Source B". Do not include the sources inside any question. Never reproduce, quote or closely paraphrase real published text, and never attribute it to a real author, publication or work — invent the passage and any attribution.',
    'Question 1: open, 4 marks, short retrieval/inference about Source A.',
    'Question 2: open, 8 marks, write a summary comparing differences between Source A and Source B.',
    'Question 3: open, 12 marks, analyse how the writer uses language in a named section of one source.',
    'Question 4: open, 16 marks, compare how the writers convey different viewpoints and perspectives across both sources.',
    'Question 5: open, 40 marks, write to present a viewpoint in a specified non-fiction form such as article, letter, speech or blog. Mark scheme must split 24 content/organisation and 16 technical accuracy.',
    'For each question, include concise markScheme points and a full-mark modelAnswer. For the writing task, modelAnswer should be a planning outline plus success criteria, not a full article.',
    'Set sourceTitle="AI-created AQA Paper 2 linked sources" and sourceUrl="".',
  ].join(' ');
};

const buildPrompt = (
  payload: ReturnType<typeof normalizePayload>,
  figureUrls: string[],
  useWebSearch: boolean,
  difficultyNote: string = ''
) => {
  const englishLanguageInstructions = getEnglishLanguageInstructions(payload);
  const resourceInstruction = payload.assignedMarks
    ? 'Follow the exact marks assigned to each question in the numbered syllabus. Leave sourceTitle/sourceUrl empty.'
    : useWebSearch
    ? 'Search for official exam-board resources (spec/sample papers/mark schemes) to pick realistic mark values. Set sourceTitle+sourceUrl per question (empty strings if unavailable).'
    : 'Use knowledge to pick realistic mark values. Leave sourceTitle/sourceUrl empty.';
  const formatInstruction = payload.allowMcq
    ? 'Mostly written-response; include MCQs only where exam-board style supports them.'
    : 'Written-response only. No MCQs.';
  const calcInstruction = payload.allowCalculation
    ? 'Calculation questions allowed where realistic.'
    : 'No calculations. isCalculation=false on every question.';
  const plotInstructions = payload.allowPlot
    ? [
        'plot: when (and only when) a question requires the student to physically draw/plot a chart, set questionType="plot" and populate plotSpec with exactly one non-null sub-object matching chartType; for every other question set plotSpec=null (all 8 sub-objects null).',
        'plot chartType="pie": give 2-8 categories with raw values; correctAngles = each value/total*360 rounded to the nearest whole degree, summing to exactly 360 (adjust the largest sector by the rounding remainder).',
        'plot chartType="bar": give 2-10 category labels with realistic correctValues; set yAxisMax comfortably above the largest value and yAxisStep to a clean gridline interval (1,2,5,10,20...).',
        'plot chartType="line": use ONLY for continuous data with a natural sequence x-axis (e.g. distance-time, temperature-time) that is read by joining consecutive points directly. NEVER use "line" for cumulative frequency -- that is always chartType="scatter" (see below), even though it is called a "cumulative frequency graph". For GCSE Science subjects (Physics/Chemistry/Biology) where the practical skill is plotting points then drawing a line/curve of best fit (e.g. cooling curves, extension-vs-force, rate-of-reaction, potential-difference-vs-current): set requiresBestFit=true and choose fitShape genuinely from the relationship (e.g. Hooke\'s law extension-vs-force → "line"; cooling curve or rate of reaction → "curve"), explaining why in fitDescription. For GCSE Maths or any other line graph with no fit judgement: set requiresBestFit=false, fitShape="none", fitDescription="".',
        'plot chartType="scatter": decide from the underlying relationship whether it is genuinely linear or inherently curved (many Biology rate/growth/enzyme-activity data curve; simple proportional relationships are linear) and set fitShape accordingly, stating why in fitDescription. Cumulative frequency graphs/diagrams/curves are ALWAYS chartType="scatter" (never "line"): connectPoints=true, fitShape="curve" (cumulative frequency curves are smooth, never straight segments), givenPoints = the (upper class boundary, cumulative frequency) pairs, xAxisMax/yAxisMax comfortably above the largest boundary/cumulative frequency.',
        'plot chartType="histogram": ALWAYS use unequal class widths (the specific GCSE skill being tested); correctFrequencyDensity = frequency / (classEnd-classStart) for every bar, never plain frequency.',
        'plot chartType="frequencyPolygon": give class boundaries and frequencies (not density); the correct point per class is (midpoint, frequency), joined by straight lines between consecutive midpoints.',
        'plot chartType="stemLeaf": give 5-30 raw values for one stem-and-leaf plot; correctRows leaves sorted ascending within each stem; key reads like "5 | 2 means 52".',
        'plot chartType="boxPlot": give raw data or a description the student can compute from; correctValues must be a valid 5-number summary (min ≤ lowerQuartile ≤ median ≤ upperQuartile ≤ max).',
        'Every plot question: state clearly in the question text (markdown, with a table for raw data) what must be plotted, and set marks to the number of gradeable features (e.g. box plot = 5, scatter = points + 1 for the fit-shape judgement).',
        'markScheme for a plot question: one bullet per gradeable feature. modelAnswer: describe the fully-correct chart in words, since it cannot contain an image.',
      ].join(' ')
    : 'Never set questionType="plot"; leave plotSpec=null on every question.';

  const diagramInstructions = payload.allowDiagram
    ? [
        'diagram: for a question that asks the student to COMPLETE an unfinished diagram (label missing parts, place missing symbols, and/or draw missing connections), set questionType="diagram".',
        'STEP 1 — prefer a template: check the template catalog below. If one matches the topic, set diagramTemplate={templateId, stringParams, numberParams, listParams} with the params it documents, leave diagramSpec=null, and put the parts/slots/connections you want the student to complete into a listParams entry with key "blankPartIds"/"blankSlotIds"/"blankConnectionIds" (values = the ids the template documents as blankable). A template deterministically renders exam-accurate artwork server-side from these params — never guess its geometry yourself.',
        `Template catalog:\n${buildDiagramTemplateCatalog()}`,
        'STEP 2 — freehand fallback: only if no template fits, leave diagramTemplate={templateId:"",stringParams:[],numberParams:[],listParams:[]} and populate diagramSpec instead (as below). For every other (non-diagram) question, leave both diagramSpec=null and diagramTemplate={templateId:"",stringParams:[],numberParams:[],listParams:[]}.',
        'diagramSpec coordinate space: ALL x/y are in a normalized 0..100 grid (0,0 = top-left, 100,100 = bottom-right). diagramSpec.title is a short caption.',
        'diagramSpec.kind="structural" (PREFERRED for the freehand fallback): a graph of labelled boxes joined by arrows — use for processes/relationships (the carbon/water/nitrogen cycle, a food web/chain, an energy-transfer chain, a reaction pathway, blood/nerve pathways). Set primitives=[]. Place each concept as a node {id (unique short slug), x, y, correctLabel, given}. connections join nodes {from,to (node ids), directed (true=arrowhead), label, given}.',
        'diagramSpec.kind="pictorial": an AI-drawn base image built ONLY from the primitives whitelist, with callout nodes pinned to features to be labelled, for anything not covered by a template. Keep the drawing SIMPLE and recognizable (a few dozen primitives max).',
        'primitives = an array of safe drawing elements, each with a "kind": "path" (d = SVG path data, only command letters M L H V C S Q T A Z and numbers), "line" (x1,y1,x2,y2), "circle" (cx,cy,r), "ellipse" (cx,cy,rx,ry), "rect" (x,y,width,height), "polygon"/"polyline" (points=[x1,y1,x2,y2,...]), "text" (x,y,text). Optional stroke/fill are a colour name or #hex only; strokeWidth 1-3. Never emit raw SVG/HTML, scripts, url() or external references.',
        'The "unfinished" part (freehand only): mark 1-3 nodes given=false (blank — the student fills them) and/or 1-2 connections given=false (missing — the student draws them). Everything given=true is shown pre-completed as scaffolding. Every node needs the true correctLabel even when given=false.',
        'acceptableLabels (every node): an array of ALSO-correct answers for that node — synonyms and common alternative spellings a student might reasonably type (e.g. correctLabel "Cell membrane" → ["plasma membrane","membrane"]; "Mitochondria" → ["mitochondrion"]). Use [] when the label has no real alternatives. Matching already ignores case and punctuation, so do not list mere case/punctuation variants.',
        'labelBank (freehand only): list the correct labels of all blank nodes PLUS 1-3 plausible distractors, in shuffled order.',
        'Set marks = number of gradeable features (blank nodes + missing connections/slots). markScheme: one bullet per blank/missing item. modelAnswer: describe the fully-completed diagram in words.',
        'figureUrl (diagram questions): if one of the provided Figure URLs is the original source image of the diagram being completed, set figureUrl to it so the student can see the real artwork alongside the interactive version. Never invent one.',
      ].join(' ')
    : 'Never set questionType="diagram"; leave diagramSpec=null and diagramTemplate={templateId:"",stringParams:[],numberParams:[],listParams:[]} on every question.';

  const countLabel = englishLanguageInstructions ? 'the fixed number of questions the paper format below requires' : `exactly ${payload.questionCount}`;

  const system = [
    'You are a senior examiner and assessment writer for the exact course described below. You write exam-practice questions, mark schemes and model answers that are accurate, unambiguous and indistinguishable in style from the real papers for this course.',
    promptSection('1. OUTPUT CONTRACT', [
      'Return ONLY one JSON object that matches the schema exactly: {"sourceMaterial": string, "questions": [...]}. No prose, comments or code fences outside it.',
      'Every question object contains every schema field. Never omit a field and never add one.',
      `questions contains ${countLabel} items.`,
      'Strings use GitHub-flavoured Markdown. Never use raw HTML.',
      'The output must parse with JSON.parse(). Never trade JSON validity for formatting.',
    ]),
    buildCourseSection(payload, 'generate'),
    promptSection('3. QUESTION DESIGN', [
      payload.ownFormat
        ? '- Each question follows the real paper format it is given, and may refer to the texts printed for its section.'
        : '- Each question tests one clearly identifiable piece of course content or skill, and is answerable on its own without seeing any other question.',
      '- Use the command words, phrasing, contexts and mark tariffs this exam board actually uses for this qualification and tier.',
      '- Every question must have exactly one defensible correct answer (or, for extended responses, a clear set of creditworthy points). No ambiguity, no trick wording, no reliance on information the student is not given.',
      '- Any data, values or context the student needs must be in the question text. Present a data set as a markdown table (| col | col |).',
      '- Numerical questions: choose values that give a clean, checkable answer, state units, and verify the arithmetic yourself before writing the mark scheme.',
      '- Never repeat a question or test the same fact twice in different words.',
      difficultyNote ? `- ${difficultyNote}` : '',
    ]),
    payload.objectiveMix ? promptSection('ASSESSMENT OBJECTIVES', objectiveRules(payload.objectiveMix)) : '',
    promptSection('4. MARKS, MARK SCHEMES AND MODEL ANSWERS', [
      '- marks: a whole number from 1 to 40, realistic for the command word and the demand on this course\'s papers.',
      `- ${resourceInstruction}`,
      '- markScheme: a string array, at least one item, one creditable marking point per element, precise enough that another examiner (or an AI marker) would award the same marks. Include the units, accepted alternatives and common errors that would lose the mark where relevant. For a levels-marked question, give the level descriptors instead.',
      '- modelAnswer: a response that would earn full marks under this mark scheme. Never empty. It must agree with the mark scheme exactly; re-check every fact and every calculation in it.',
      '- commandWord: the exact command word the question uses (e.g. Calculate, Explain, Evaluate, State). Never empty.',
      '- isCalculation: true only when a numeric calculation is required.',
      '- skillsAssessed: at least one item naming the assessment objective, e.g. "AO1 Knowledge", "AO2 Application".',
      ...METADATA_RULES,
      payload.ownFormat
        ? '- Write each question as fully as its real format needs, with its bullet points. markScheme: the level descriptors and indicative content an examiner would use, ≤40 words per item. modelAnswer: the plan of a top-band answer, ≤150 words, never a full essay. skillsAssessed ≤2 items.'
        : '- Keep all text fields concise: question ≤2 sentences (plus any data table it needs), markScheme items ≤15 words each, modelAnswer ≤40 words, skillsAssessed ≤1 item.',
    ]),
    promptSection('5. QUESTION FORMATS', [
      `- ${formatInstruction}`,
      `- ${calcInstruction}`,
      '- MCQ: questionType="mcq", 3 or 4 options (no letters in the option text), exactly one correct option, correctOption = the letter (A/B/C/D) of that option, and modelAnswer explains why it is correct. Distractors must be plausible but unambiguously wrong. Use the mark value this course gives a multiple-choice question.',
      '- Open: questionType="open", options=[], correctOption="".',
      `- ${plotInstructions}`,
      `- ${diagramInstructions}`,
      `- figureUrl: use a provided figure URL where relevant, else "".${figureUrls.length > 0 ? '' : ' Do not invent figureUrls.'}`,
    ]),
    englishLanguageInstructions ? promptSection('6. FIXED PAPER FORMAT', [englishLanguageInstructions]) : '',
    promptSection('7. MATHEMATICS AND SOURCES', [
      '- Math: inline \\\\(...\\\\), display \\\\[...\\\\]. Double-escape every backslash in JSON. Always group powers and subscripts: x^{2}, not x^2.',
      '- sourceMaterial: only for separate extracts or sources needed to answer the questions; otherwise an empty string. Any extract must be original writing composed for this paper. Never reproduce, quote or closely paraphrase real published text (novels, poems, lyrics, speeches, articles, scripture), and never attribute it to a real author, publication or work: invent the passage and any attribution.',
    ]),
    promptSection('8. FINAL VALIDATION', [
      'Before responding, silently check every question:',
      '- Is it on this specification, at this tier, on this paper and inside the requested topic/subtopic?',
      '- Is the question unambiguous, and does its correct answer actually match the markScheme, modelAnswer and (for MCQ) correctOption?',
      '- Is every calculation in the modelAnswer correct, with units?',
      '- Are the marks realistic, and does the markScheme give enough creditable points for them?',
      '- Is every field present, every required string non-empty, and the JSON valid?',
      'Fix anything that fails before responding. Do not reveal this check.',
    ]),
    promptSection('9. NON-NEGOTIABLE', [
      `Generate ${countLabel} questions. Not fewer, not more.`,
      'Do not include content outside this course, tier, paper or topic to reach the count.',
      'Return the JSON object and nothing else.',
    ]),
  ]
    .filter(Boolean)
    .join('\n\n');

  const user = [
    payload.topic
      ? `Topic: ${payload.topic}`
      : payload.topicPool.length > 0
        ? mixedTopicsInstruction(payload)
        : `No specific topic given. Generalise across ${payload.paper ? `the topics assessed on ${payload.paper} of the specification` : 'the whole specification'}, choosing a well-rounded, representative spread of topics.`,
    payload.subtopic ? `Subtopic focus: ${payload.subtopic}. Concentrate the questions on this subtopic rather than the whole topic.` : '',
    payload.learningObjective ? `Learning objective: ${payload.learningObjective}` : '',
    payload.learningObjective && isDataAnalysisObjective(payload.learningObjective)
      ? 'This is a data-analysis focused session: at least half of the generated questions must present a small, realistic data set as a markdown table (| col | col |) that the student must read, calculate from, or interpret (e.g. rates, means, percentages, trends). Do not make every question purely descriptive or recall-based.'
      : '',
    payload.allowPlot
      ? `MANDATORY: exactly ${mandatedVisualCount(payload.questionCount)} of the ${payload.questionCount} questions in this set MUST have questionType="plot" with a fully populated plotSpec — this is a hard requirement, not optional. Choose the chart type genuinely implied by the topic/subtopic (e.g. "Scatter graphs and lines of best fit" → chartType="scatter"; "histograms with unequal class widths" → chartType="histogram"; "box plots" → chartType="boxPlot"). Do not skip this requirement.`
      : '',
    payload.allowDiagram
      ? `MANDATORY: at least ${mandatedVisualCount(payload.questionCount)} of the ${payload.questionCount} questions MUST have questionType="diagram" (an unfinished diagram for the student to complete). Prefer a matching diagramTemplate from the catalog above; fall back to freehand diagramSpec (kind="structural" for processes/relationships, kind="pictorial" only for simple recognizable labelled structures) only when no template fits. Do not skip this requirement.`
      : '',
    payload.paper ? `${payload.paper}. Only include content that is assessed on this paper of the specification, not content exclusive to another paper.` : '',
    payload.prompt ? `Prompt requirements: ${payload.prompt}` : '',
    payload.objectives.length > 0
      ? `Assessment objective of each question, in order: ${payload.objectives.map((name, i) => `${i + 1}. ${name}`).join('  ')}. ` +
        'Give each the marks its demand carries on a real paper: usually 1-3 for knowledge, and at least 3-6 where a student must analyse, evaluate or solve a problem.' +
        (payload.prompt ? ' If the prompt requirements ask for a particular kind of question, they come first.' : '')
      : '',
    figureUrls.length > 0 ? `Figure URLs:\n${figureUrls.map((url, i) => `${i + 1}. ${url}`).join('\n')}` : '',
    // A part of a mixed set already has topics of its own, so it is not told to take a slice.
    payload.part
      ? [
          payload.topicPool.length > 0 ? '' : partInstruction(payload.part, payload.questionCount),
          payload.part.index > 0 ? 'Leave sourceMaterial as an empty string and make every question self-contained.' : '',
        ]
          .filter(Boolean)
          .join(' ')
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  return { system, user };
};

const buildResponsesBody = (
  config: ReturnType<typeof getAIConfig>,
  system: string,
  user: string,
  useWebSearch: boolean,
  maxTokens: number
) => {
  const body: Record<string, unknown> = {
    model: config.model,
    temperature: 0.7,
    input: [
      { role: 'system', content: [{ type: 'input_text', text: system }] },
      { role: 'user', content: [{ type: 'input_text', text: user }] },
    ],
    text: { format: { type: 'json_schema', name: 'mixed_exam_questions', schema: SCHEMA, strict: true } },
  };

  body.max_output_tokens = maxTokens;

  if (useWebSearch) {
    body.tools = config.isOpenRouter
      ? [
          {
            type: 'openrouter:web_search',
            parameters: {
              max_results: 2,
              max_total_results: 2,
              search_context_size: 'low',
              user_location: { type: 'approximate', country: 'GB', timezone: 'Europe/London' },
            },
          },
        ]
      : [
          {
            type: 'web_search',
            user_location: { type: 'approximate', country: 'GB', timezone: 'Europe/London' },
          },
        ];
    body.tool_choice = 'auto';
    if (!config.isOpenRouter) {
      body.include = ['web_search_call.action.sources'];
    }
  }

  return body;
};

const requestResponses = async (
  config: ReturnType<typeof getAIConfig>,
  system: string,
  user: string,
  useWebSearch: boolean,
  maxTokens: number
) => {
  const commonHeaders = buildAIHeaders(config);
  const response = await fetch(`${config.baseUrl}/responses`, {
    method: 'POST',
    headers: commonHeaders,
    body: JSON.stringify(buildResponsesBody(config, system, user, useWebSearch, maxTokens)),
  });

  if (!response.ok) {
    return { parsed: null, errorText: await response.text() };
  }

  const body = (await response.json().catch(() => null)) as (OpenAIResponseBody & { status?: string }) | null;
  if (!body) return { parsed: null, errorText: 'The provider returned an unreadable response.' };
  const parsed = extractQuestionsFromResponsesBody(body);
  if (!parsed && body.status === 'incomplete') throw new GenerationTruncatedError();
  if (!parsed) {
    console.warn('[generate-questions] Invalid question JSON from /responses', {
      outputItems: body.output?.length, characters: body.output_text?.length,
    });
    throw new Error('AI response was not valid question JSON.');
  }
  return { parsed, errorText: '' };
};

const requestChatFallback = async (
  config: ReturnType<typeof getAIConfig>,
  system: string,
  user: string,
  responsesErrorText: string,
  useWebSearch: boolean,
  maxTokens: number
) => {
  const commonHeaders = buildAIHeaders(config);
  const tools =
    useWebSearch && config.isOpenRouter
      ? [
          {
            type: 'openrouter:web_search',
            parameters: {
              max_results: 2,
              max_total_results: 2,
              search_context_size: 'low',
              user_location: { type: 'approximate', country: 'GB', timezone: 'Europe/London' },
            },
          },
        ]
      : undefined;

  const chatResponse = await fetch(`${config.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: commonHeaders,
    body: JSON.stringify({
      model: config.model,
      temperature: 0.7,
      max_tokens: maxTokens,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      ...(tools ? { tools, tool_choice: 'auto' } : {}),
      ...(config.supportsJsonSchema
        ? { response_format: { type: 'json_schema', json_schema: { name: 'mixed_exam_questions', schema: SCHEMA, strict: true } } }
        : { response_format: { type: 'json_object' } }),
    }),
  });

  if (!chatResponse.ok) {
    // Provider error text stays in the server log; job rows and responses show a plain message.
    console.error('[generate-questions] provider error', {
      responses: responsesErrorText.slice(0, 600),
      chatStatus: chatResponse.status,
      chat: (await chatResponse.text()).slice(0, 600),
    });
    throw new Error('The AI provider could not generate questions. Please try again.');
  }

  const chatBody = (await chatResponse.json().catch(() => ({}))) as ChatCompletionsResponseBody;
  const firstMessage = chatBody.choices?.[0]?.message;
  const parsedField = tryExtractFromUnknown(firstMessage?.parsed);
  if (parsedField) return parsedField;

  const content = firstMessage?.content;
  const textContent =
    typeof content === 'string'
      ? content
      : Array.isArray(content)
        ? content
            .map((part) => (part?.type === 'text' ? part.text || '' : ''))
            .join('\n')
        : '';
  const parsed = extractJson(textContent);
  if (!parsed) {
    // Provider content includes the answer key. Only log diagnostic metadata -- with the
    // token counts, which show whether reasoning used up the cap.
    const usage = chatBody.usage as
      | { completion_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number } }
      | undefined;
    console.warn('[generate-questions] Invalid question JSON from /chat/completions', {
      finishReason: chatBody.choices?.[0]?.finish_reason,
      characters: textContent.length,
      maxTokens,
      outputTokens: usage?.completion_tokens,
      reasoningTokens: usage?.completion_tokens_details?.reasoning_tokens,
    });
    if (chatBody.choices?.[0]?.finish_reason === 'length') throw new GenerationTruncatedError();
    throw new Error('AI chat/completions response was not valid question JSON.');
  }
  return parsed;
};

const aiGenerate = async (
  payload: ReturnType<typeof normalizePayload>,
  figureUrls: string[],
  difficultyNote: string = ''
): Promise<AIQuestionResult> => {
  const config = getAIConfig();
  const maxTokens = generationTokenBudget(payload.questionCount, payload.plannedMarks);
  const canUseWebSearch =
    payload.useOnlineResources &&
    ((config.isOpenAIHosted && config.baseUrl === OPENAI_DEFAULT_BASE_URL) || config.isOpenRouter);
  const { system, user } = buildPrompt(payload, figureUrls, canUseWebSearch, difficultyNote);

  // OpenRouter: skip /responses (unsupported) and go straight to chat
  if (config.isOpenRouter) {
    if (canUseWebSearch) {
      try {
        const generated = await requestChatFallback(config, system, user, '', true, maxTokens);
        return { generated, usedOnlineResources: true, onlineLookupFailed: false, onlineLookupReason: '' };
      } catch (err) {
        // A reply cut off at the output limit is about its size, not web search: the same
        // request without search stops at the same place (twice ~40 s, then a failed job).
        if (err instanceof GenerationTruncatedError) throw err;
        const fallbackPrompt = buildPrompt(payload, figureUrls, false, difficultyNote);
        const generated = await requestChatFallback(config, fallbackPrompt.system, fallbackPrompt.user, '', false, maxTokens);
        return { generated, usedOnlineResources: false, onlineLookupFailed: true, onlineLookupReason: 'Web search failed.' };
      }
    }
    const generated = await requestChatFallback(config, system, user, '', false, maxTokens);
    return { generated, usedOnlineResources: false, onlineLookupFailed: false, onlineLookupReason: '' };
  }

  if (canUseWebSearch) {
    const webResponse = await requestResponses(config, system, user, true, maxTokens);
    if (webResponse.parsed) {
      return { generated: webResponse.parsed, usedOnlineResources: true, onlineLookupFailed: false, onlineLookupReason: '' };
    }
    const fallbackPrompt = buildPrompt(payload, figureUrls, false, difficultyNote);
    const fallbackResponse = await requestResponses(config, fallbackPrompt.system, fallbackPrompt.user, false, maxTokens);
    if (fallbackResponse.parsed) {
      return { generated: fallbackResponse.parsed, usedOnlineResources: false, onlineLookupFailed: true, onlineLookupReason: 'Provider rejected web search.' };
    }
    const chatGenerated = await requestChatFallback(config, fallbackPrompt.system, fallbackPrompt.user, fallbackResponse.errorText || webResponse.errorText, false, maxTokens);
    return { generated: chatGenerated, usedOnlineResources: false, onlineLookupFailed: true, onlineLookupReason: 'Provider rejected web search.' };
  }

  const response = await requestResponses(config, system, user, false, maxTokens);
  if (response.parsed) {
    return { generated: response.parsed, usedOnlineResources: false, onlineLookupFailed: false, onlineLookupReason: '' };
  }
  const chatGenerated = await requestChatFallback(config, system, user, response.errorText, false, maxTokens);
  return { generated: chatGenerated, usedOnlineResources: false, onlineLookupFailed: false, onlineLookupReason: '' };
};

const mergeAIResults = (results: AIQuestionResult[]): AIQuestionResult => ({
  generated: {
    questions: results.flatMap((result) => (Array.isArray(result.generated.questions) ? result.generated.questions : [])),
    sourceMaterial: results.map((result) => result.generated.sourceMaterial).find(Boolean),
  },
  usedOnlineResources: results.some((result) => result.usedOnlineResources),
  onlineLookupFailed: results.some((result) => result.onlineLookupFailed),
  onlineLookupReason: results.map((result) => result.onlineLookupReason).find(Boolean) ?? '',
});

/**
 * Generate `payload.questionCount` questions. A reply cut off at the output limit is split
 * in two and both halves run at once, rather than resending the same request to stop at
 * the same place.
 *
 * Only a free-form request can be halved. A mock's prompt numbers its slots with their
 * marks, and an English Language paper is one fixed sequence over shared extracts; half the
 * count against the whole plan would misalign every question after the split. Those throw
 * the truncation to their caller, and a mock batch retries itself.
 */
const aiGenerateSplitting = async (
  payload: ReturnType<typeof normalizePayload>,
  figureUrls: string[],
  difficultyNote: string = '',
  splittable = true
): Promise<AIQuestionResult> => {
  try {
    return await aiGenerate(payload, figureUrls, difficultyNote);
  } catch (err) {
    if (!splittable || !(err instanceof GenerationTruncatedError) || payload.questionCount < 2) throw err;
    const first = Math.ceil(payload.questionCount / 2);
    const sizes = [first, payload.questionCount - first];
    const topics = splitTopicPool(payload, sizes);
    const objectives = splitObjectives(payload, sizes);
    const halves = await Promise.all(
      sizes.map((questionCount, index) =>
        aiGenerateSplitting({ ...payload, questionCount, topicPool: topics[index], objectives: objectives[index] }, figureUrls, difficultyNote)
      )
    );
    return mergeAIResults(halves);
  }
};

/** Questions per request when a set is written in parts. Generation time grows with the
 *  length of the reply, so parts of this size run side by side finish in about one part's time. */
const QUESTIONS_PER_PART = 4;
/** Up to this many questions, a set is one request. On the production model (it thinks before
 *  it answers, a fixed cost per request) parts left 10 questions at ~18 s while tripling the
 *  prompt cost, but took 20 from 27 s to 15 s (median of 3 runs each, 21 December 2026). */
const SINGLE_REQUEST_UP_TO = 10;

/**
 * Generate a free-form set of more than SINGLE_REQUEST_UP_TO questions as parts of at most
 * QUESTIONS_PER_PART requested at once, instead of one long reply: 20 questions took ~85 s
 * and then failed in production.
 * Each part is told which slice of the content it covers so parts do not write the same
 * questions; exact repeats are still dropped by appendUniqueQuestions, and any shortfall is
 * backfilled by the caller.
 *
 * - Only the first part searches the web; the others would fetch the same pages again.
 * - Only the first part may write shared sourceMaterial, because the merged set shows one.
 * - The plot and diagram quotas buildPrompt mandates per request are spread across parts, so
 *   the set gets what one request would have asked for rather than one per part.
 * - A part that fails is logged and left to the backfill; the set fails only if every part does.
 */
const aiGenerateInParts = async (
  payload: ReturnType<typeof normalizePayload>,
  figureUrls: string[],
  difficultyNote: string
): Promise<AIQuestionResult> => {
  const sizes =
    payload.questionCount > SINGLE_REQUEST_UP_TO ? evenParts(payload.questionCount, partSize(QUESTIONS_PER_PART)) : [payload.questionCount];
  if (sizes.length === 1) return aiGenerateSplitting(payload, figureUrls, difficultyNote);
  const plots = payload.allowPlot ? mandatedVisualCount(payload.questionCount) : 0;
  const diagrams = payload.allowDiagram ? mandatedVisualCount(payload.questionCount) : 0;
  const topics = splitTopicPool(payload, sizes);
  const objectives = splitObjectives(payload, sizes);
  const settled = await Promise.allSettled(
    sizes.map((questionCount, index) =>
      aiGenerateSplitting(
        {
          ...payload,
          questionCount,
          topicPool: topics[index],
          objectives: objectives[index],
          useOnlineResources: payload.useOnlineResources && index === 0,
          allowPlot: index < plots,
          allowDiagram: index >= sizes.length - diagrams,
          part: { index, of: sizes.length, total: payload.questionCount },
        },
        figureUrls,
        difficultyNote
      )
    )
  );
  const results = settled.flatMap((outcome) => (outcome.status === 'fulfilled' ? [outcome.value] : []));
  const failures = settled.flatMap((outcome) => (outcome.status === 'rejected' ? [outcome.reason] : []));
  if (results.length === 0) throw failures[0];
  if (failures.length > 0) {
    console.warn('[generate-questions] parts failed; the backfill replaces them', failures.map(String));
  }
  // A question one part wrote in other words from another's is dropped here, and the
  // backfill writes a fresh one: on the production model 2 of 6 sets had such a pair.
  const perPart = results.map((result) => (Array.isArray(result.generated.questions) ? result.generated.questions : []));
  const kept = dropCrossPartRepeats(perPart, (question) => (question && typeof question.question === 'string' ? question.question : ''));
  const dropped = perPart.reduce((sum, questions, index) => sum + questions.length - kept[index].length, 0);
  if (dropped > 0) console.warn(`[generate-questions] dropped ${dropped} question(s) repeated across parts`);
  return mergeAIResults(results.map((result, index) => ({ ...result, generated: { ...result.generated, questions: kept[index] } })));
};

const aiBackfillQuestions = async (
  payload: ReturnType<typeof normalizePayload>,
  figureUrls: string[],
  existingQuestions: ExamQuestion[],
  missingCount: number,
  difficultyNote: string = ''
) => {
  const config = getAIConfig();
  // A mixed set's replacements go on the topics after the ones the set was given.
  const backfillPayload = {
    ...payload,
    questionCount: missingCount,
    useOnlineResources: false,
    topicPool: splitTopicPool(payload, [payload.questionCount, missingCount])[1],
    objectives: payload.objectiveMix ? objectiveNames(missingCount, payload.objectiveMix) : [],
  };
  const { system, user } = buildPrompt(backfillPayload, figureUrls, false, difficultyNote);
  const avoidList = existingQuestions.map((question, index) => ({
    index: index + 1,
    question: txt(question.question, 220),
    marks: question.marks,
    questionType: question.questionType,
  }));
  const backfillUser = [
    user,
    'Existing usable questions to avoid repeating:',
    JSON.stringify(avoidList),
    `Generate exactly ${missingCount} additional usable question(s). Each item must include usable question text, marks, markScheme, modelAnswer, and MCQ option data when questionType is "mcq".`,
  ].join('\n\n');

  const maxTokens = generationTokenBudget(missingCount);
  if (config.isOpenRouter) return requestChatFallback(config, system, backfillUser, '', false, maxTokens);
  const responsesResult = await requestResponses(config, system, backfillUser, false, maxTokens);
  if (responsesResult.parsed) return responsesResult.parsed;
  return requestChatFallback(config, system, backfillUser, responsesResult.errorText, false, maxTokens);
};

const appendUniqueQuestions = (
  target: ExamQuestion[],
  seen: Set<string>,
  rawQuestions: ExamQuestion[],
  payload: ReturnType<typeof normalizePayload>,
  sourceMaterialItems: string[],
  figureUrls: string[],
  describe: (question: ExamQuestion, raw: unknown, index: number) => QuestionMetadata
) => {
  let malformedCount = 0;

  for (const rawQuestion of rawQuestions) {
    if (target.length >= payload.questionCount) break;
    const sourceMaterial = getSourceMaterialFromRawItem(rawQuestion, payload);
    if (sourceMaterial) {
      sourceMaterialItems.push(sourceMaterial);
      continue;
    }

    const question = normalizeQuestion(rawQuestion, payload, figureUrls);
    if (!question) {
      malformedCount += 1;
      continue;
    }

    const key = getQuestionFingerprint(question);
    if (seen.has(key)) continue;
    seen.add(key);
    target.push({ ...question, metadata: describe(question, rawQuestion, target.length) });
  }

  return malformedCount;
};

const getSources = (questions: ExamQuestion[]): SourceReference[] => {
  const sources: SourceReference[] = [];
  const seen = new Set<string>();

  for (const question of questions) {
    if (!question.sourceUrl || seen.has(question.sourceUrl)) continue;
    seen.add(question.sourceUrl);
    sources.push({
      title: question.sourceTitle || question.sourceUrl,
      url: question.sourceUrl,
    });
  }

  return sources.slice(0, 8);
};

async function validateTopicWithAI(
  payload: Pick<ReturnType<typeof normalizePayload>, 'topic' | 'subject' | 'examBoard' | 'examType' | 'specification'>,
  config: ReturnType<typeof getAIConfig>
): Promise<{ valid: boolean; reason: string }> {
  const { topic, subject, examBoard, examType, specification } = payload;

  const specLine = specification ? `Specification / option: ${specification}.\n` : '';
  const prompt =
    `Exam board expert. Decide whether the student's topic is genuinely assessable in this qualification.\n\n` +
    `Subject: ${subject}\nExam board: ${getExamBoardLabel(examBoard ?? '')}\nQualification: ${getExamTypeLabel(examType)}\n${specLine}` +
    `Student topic: "${topic}"\n\n` +
    `Rules:\n` +
    `- ACCEPT topics that directly appear in, or are a clear sub-topic of, this specification.\n` +
    `- ACCEPT borderline or ambiguous topics (give benefit of the doubt).\n` +
    `- REJECT only when the topic clearly belongs to a different subject, a different exam level, or is not assessable by this board.\n\n` +
    `Reply with JSON only, no prose: {"valid": true, "reason": ""} or {"valid": false, "reason": "<one concise sentence>"}`;

  try {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(config),
      body: JSON.stringify({
        model: config.model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0,
        // The verdict is ~20 tokens, but a thinking model reasons first and max_tokens covers
        // both: at 80 the production model spent 74 on reasoning and stopped at `{"valid`,
        // which failed open, so no topic was ever refused (21 December 2026).
        max_tokens: 80 + REASONING_ALLOWANCE,
        response_format: { type: 'json_object' },
      }),
    });

    if (!response.ok) return { valid: true, reason: '' }; // fail open

    const data = (await response.json()) as { choices?: { finish_reason?: string; message?: { content?: string } }[] };
    const content = data.choices?.[0]?.message?.content ?? '';
    let parsed: { valid?: boolean; reason?: string } | null = null;
    try {
      parsed = content ? (JSON.parse(content) as { valid?: boolean; reason?: string }) : null;
    } catch {
      parsed = null;
    }
    if (!parsed) {
      // Still fails open, but says so: that is how every verdict cut off at 80 went unnoticed.
      console.warn('[generate-questions] Unreadable topic verdict; allowing the topic', {
        finishReason: data.choices?.[0]?.finish_reason,
        characters: content.length,
      });
      return { valid: true, reason: '' };
    }
    const isValid = parsed.valid !== false;

    if (isValid) return { valid: true, reason: '' };

    const aiReason = typeof parsed.reason === 'string' && parsed.reason.trim() ? parsed.reason.trim() : '';
    const examBoardLabel = examBoard ? getExamBoardLabel(examBoard) : 'this exam board';
    const examTypeLabel = examType ? getExamTypeLabel(examType) : 'this qualification';
    const fallbackReason =
      `"${topic}" doesn't appear to be part of ${examBoardLabel} ${examTypeLabel} ${subject}. ` +
      `Check your qualification settings or try a topic from your specification.`;

    return { valid: false, reason: aiReason || fallbackReason };
  } catch {
    return { valid: true, reason: '' }; // fail open on any error
  }
}

/**
 * Cached spec-validation gate. Runs at temperature 0 with no side effects, so
 * the verdict is the same for every student on the same course asking about
 * the same topic — safe to share across requests, unlike question generation
 * itself, which should stay fresh on every call.
 */
const cachedValidateTopicWithAI = (
  fields: Pick<ReturnType<typeof normalizePayload>, 'topic' | 'subject' | 'examBoard' | 'examType' | 'specification'>
) => {
  // v2: every verdict cached before 21 December 2026 was a fail-open pass from a reply cut off
  // at max_tokens 80, so none of them is a real verdict.
  const key = `ai:topic-validation:v2:${JSON.stringify([fields.subject, fields.examBoard, fields.examType, fields.specification, fields.topic])}`;
  return getOrSetCache(key, 60 * 60 * 24 * 7, () => validateTopicWithAI(fields, getAIConfig()));
};

/**
 * The stages a generation run passes through, in order.
 *
 * Exposed because generation is also driven as a background job
 * (`/api/assignments/generate`), which reports the current stage to a polling
 * teacher. A 74-second wait behind one spinner is indistinguishable from a hang.
 */
export type GenerationStage = 'validating' | 'generating' | 'backfilling' | 'finalising';

export type GenerationSuccess = {
  questionCount: number;
  questions: ExamQuestion[];
  sourceMaterial: string;
  sources: ReturnType<typeof getSources>;
  usedOnlineResources: boolean;
  warnings: string[];
};

export type GenerationFailure = { error: string; status: number };

export const isGenerationFailure = (
  result: GenerationSuccess | GenerationFailure
): result is GenerationFailure => 'error' in result;

/**
 * The checks that need no model call. `curatedTopic` is true when the topic matched this
 * qualification's curated topic list -- the same thing the AI specification check confirms.
 */
function checkPayload(
  payload: ReturnType<typeof normalizePayload>,
  isMock: boolean
): { problem: GenerationFailure | null; curatedTopic: boolean } {
  const fail = (error: string) => ({ problem: { error, status: 400 }, curatedTopic: false });
  if (!payload.examBoard || !SUPPORTED_EXAM_BOARDS.includes(payload.examBoard)) {
    return fail(`Exam board must be one of: ${SUPPORTED_EXAM_BOARDS_LABEL}.`);
  }
  if (!payload.examType || !SUPPORTED_EXAM_TYPES.includes(payload.examType)) {
    return fail(`Qualification must be one of: ${SUPPORTED_EXAM_TYPES_LABEL}.`);
  }
  if (!payload.subject || !SUPPORTED_SUBJECTS.includes(payload.subject as SupportedSubject)) {
    return fail(`Subject must be one of: ${SUPPORTED_SUBJECTS.join(', ')}.`);
  }
  // UK English Language practice is built around the AQA papers. Other countries have a
  // single board of their own, so the restriction must not apply to them.
  if (payload.subject === 'english language' && isUkQualification(payload.examType) && payload.examBoard !== 'aqa') {
    return fail('UK English Language practice currently supports AQA only.');
  }
  if (isMock || getEnglishLanguagePaper(payload) || !payload.topic) return { problem: null, curatedTopic: false };

  const allowedTopics = getMajorTopicsForQualification({
    subject: payload.subject,
    examBoard: payload.examBoard,
    examType: payload.examType,
    specification: payload.specification,
  });
  const topicError = getQualificationTopicError(payload.topic, allowedTopics);
  if (topicError) return fail(topicError);
  const relevanceError = getTopicRelevanceError({
    topic: payload.topic,
    subject: payload.subject,
    examBoard: payload.examBoard,
    examType: payload.examType,
    specification: payload.specification,
  });
  if (relevanceError) return fail(relevanceError);
  return { problem: null, curatedTopic: allowedTopics.length > 0 };
}

/**
 * Refuses, without a model call, any request generation itself would refuse. Callers run it
 * before charging the daily AI quota, so a rejected request costs nothing.
 */
export const checkQuestionRequest = (raw: GenerateQuestionsPayload): GenerationFailure | null =>
  checkPayload(normalizePayload(raw), false).problem;

/**
 * Generate a validated question set.
 *
 * Split out of `POST` so the background job route can run exactly the same
 * pipeline without an internal HTTP hop (which would have to forward the
 * caller's session cookie). `POST` keeps ownership of auth and rate limiting;
 * everything after that lives here.
 */
export async function generateQuestionSet(
  rawBody: GenerateQuestionsPayload,
  ctx: {
    supabase: Awaited<ReturnType<typeof createClient>>;
    userId: string;
    timer: StageTimer;
    onStage?: (stage: GenerationStage) => void;
    /** Server-resolved syllabus entries, one per question. Never taken from the request. */
    mockPlan?: { focus: string; marks: number; topic?: string; objectives?: number[] }[];
    /** The real paper a mock's questions are written for, for their metadata. */
    mockPaper?: string;
    previousQuestions?: string[];
    /** A full mock paper's own rule, such as being non-calculator. Server-authored only. */
    mockNote?: string;
    /**
     * One section of a real English paper (src/lib/mocks/english.ts): its format, the texts
     * printed for it and the texts the model must write. Replaces the self-contained rule.
     * Server-authored only.
     */
    mockSection?: string;
  }
): Promise<GenerationSuccess | GenerationFailure> {
  const { supabase, userId, timer } = ctx;
  const onStage = ctx.onStage ?? (() => {});
  const payload = normalizePayload(rawBody, !!ctx.mockPlan);
  if (ctx.mockPlan) payload.plannedMarks = ctx.mockPlan.reduce((sum, slot) => sum + slot.marks, 0);
  if (ctx.mockPlan && (ctx.mockSection || !usesAqaEnglishLanguagePapers(payload))) {
    payload.topic = 'Custom mock syllabus';
    payload.ownFormat = !!ctx.mockSection;
    payload.prompt = 'Follow this numbered syllabus exactly in order. Only test the assigned focus for each question. ' +
      'Use each assigned mark value exactly. Match the demand and mark scheme to it. Use MCQs only for one mark. ' +
      (ctx.mockSection ??
        'Each question must be self-contained. Do not refer to missing diagrams or shared sources. ' +
          'A focus that links two topics ("... linked with ...") is one question that draws on both, as a synoptic question on a real paper does.') +
      (ctx.mockSection ? '\n\nTHIS SECTION\'S QUESTIONS:\n' : '\n') +
      (ctx.mockNote ? ctx.mockNote + '\n' : '') +
      ctx.mockPlan.map(({ focus, marks, objectives }, i) => `${i + 1}. ${focus} [${marks} marks${objectives ? ': ' + planLabel(objectives) : ''}]`).join('\n');
    if (ctx.previousQuestions?.length) {
      payload.prompt += '\nAvoid repeating any of these earlier questions: ' +
        JSON.stringify(ctx.previousQuestions.map(q => q.slice(0, 240)));
    }
  }

  const { problem, curatedTopic } = checkPayload(payload, !!ctx.mockPlan);
  if (problem) return problem;
  if (payload.topicPool.length > 0) {
    // Held to the course's own topic list, as a typed topic is (checkPayload).
    const allowedTopics = getMajorTopicsForQualification(payload);
    payload.topicPool = payload.topicPool.filter((name) => !getQualificationTopicError(name, allowedTopics));
  }
  const englishLanguagePaper = getEnglishLanguagePaper(payload);
  if (englishLanguagePaper) {
    payload.questionCount = englishLanguagePaper === 'paper1' ? 8 : 5;
    payload.allowMcq = englishLanguagePaper === 'paper1';
    payload.allowCalculation = false;
  }

  const config = getAIConfig();
  const missingKeyError = getMissingHostedKeyError(config);
  if (missingKeyError) {
    return { error: missingKeyError, status: 500 };
  }

  const course = courseFacts({ ...payload, examBoard: payload.examBoard ?? '', examType: payload.examType ?? '' });
  // A mock's plan carries its objectives; a free-form set gets one per question here.
  const mix = objectiveMix({ name: course.course, tier: course.tier, paper: ctx.mockPaper ?? payload.paper });
  if (ctx.mockPlan ? ctx.mockPlan.some((slot) => slot.objectives) : !englishLanguagePaper) payload.objectiveMix = mix;
  if (mix && !ctx.mockPlan) payload.objectives = objectiveNames(payload.questionCount, mix);

  // AI spec validation -- skipped for English Language (fixed paper formats have their own
  // logic), for mocks, for a topic just matched against this qualification's curated
  // list, which is exactly what the model call would confirm, and when there is no topic:
  // the topic is optional, but asked about "" the model refuses, which it did for every
  // blank-topic set once its verdicts were read (21 December 2026). It is cached only when
  // Upstash is configured, and otherwise costs a model call on every request that needs it.
  // The difficulty note is an independent read, so the two run side by side.
  const needsSpecCheck = !ctx.mockPlan && !englishLanguagePaper && !curatedTopic && !!payload.topic;
  if (needsSpecCheck) onStage('validating');
  const [specCheck, difficultyNote] = await Promise.all([
    needsSpecCheck
      ? timer.step('specValidationMs', () =>
          cachedValidateTopicWithAI({
            topic: payload.topic,
            subject: payload.subject,
            examBoard: payload.examBoard,
            examType: payload.examType,
            specification: payload.specification,
          })
        )
      : Promise.resolve({ valid: true, reason: '' }),
    ctx.mockPlan ? Promise.resolve('') : timer.step('difficultyNoteMs', () => getDifficultyNote(supabase, userId, payload)),
  ]);
  if (!specCheck.valid) {
    return { error: specCheck.reason, status: 400 };
  }

  const figureUrls = dedupe([payload.figureUrl, ...extractFigureUrls(payload.prompt)].filter(Boolean)).slice(0, 8);
  const warnings: string[] = [];

  onStage('generating');
  const aiResult = await timer.step('aiGenerateMs', () =>
    ctx.mockPlan || englishLanguagePaper
      ? aiGenerateSplitting(payload, figureUrls, difficultyNote, false)
      : aiGenerateInParts(payload, figureUrls, difficultyNote)
  );
  if (aiResult.onlineLookupFailed) {
    warnings.push(
      `Online resource lookup was unavailable, so marks were chosen without live source lookup.${aiResult.onlineLookupReason ? ` ${aiResult.onlineLookupReason}` : ''}`
    );
  }

  const describe = (question: ExamQuestion, raw: unknown, index: number) =>
    describeQuestion(
      course,
      question,
      raw,
      ctx.mockPlan
        ? { topic: ctx.mockPlan[index]?.topic, paper: ctx.mockPaper }
        : {
            topic: payload.topic,
            topics: payload.topicPool,
            paper: englishLanguagePaper ? (englishLanguagePaper === 'paper1' ? 'Paper 1' : 'Paper 2') : payload.paper,
          }
    );
  const uniqueQuestions: ExamQuestion[] = [];
  const seen = new Set<string>();
  const rawQuestions = Array.isArray(aiResult.generated.questions) ? aiResult.generated.questions : [];
  const sourceMaterialItems: string[] = [];
  let malformedCount = appendUniqueQuestions(uniqueQuestions, seen, rawQuestions, payload, sourceMaterialItems, figureUrls, describe);
  let totalRawQuestions = rawQuestions.length;

  let backfillFailed = false;
  // Mocks retry against their exact slot marks and topics. Generic backfill can shift those assignments.
  for (let round = 0; !ctx.mockPlan && round < MAX_BACKFILL_ROUNDS && uniqueQuestions.length < payload.questionCount; round++) {
    try {
      onStage('backfilling');
      const missingCount = payload.questionCount - uniqueQuestions.length;
      const backfillRaw = await timer.step('aiBackfillMs', () =>
        aiBackfillQuestions(payload, figureUrls, uniqueQuestions, missingCount, difficultyNote)
      );
      const backfillQuestions = Array.isArray(backfillRaw.questions) ? backfillRaw.questions : [];
      totalRawQuestions += backfillQuestions.length;
      malformedCount += appendUniqueQuestions(uniqueQuestions, seen, backfillQuestions, payload, sourceMaterialItems, figureUrls, describe);
    } catch {
      backfillFailed = true;
    }
  }
  if (backfillFailed && uniqueQuestions.length < payload.questionCount) {
    warnings.push('Replacement question generation could not complete.');
  }

  if (uniqueQuestions.length === 0) {
    if (ctx.mockPlan) return { error: 'No usable questions in this batch.', status: 502 };
    // Without the raw items this failure is undiagnosable: the message says only that
    // everything was discarded, not which required field was missing.
    console.error(
      '[generate-questions] every returned item failed normalisation',
      JSON.stringify(
        {
          subject: payload.subject,
          examBoard: payload.examBoard,
          examType: payload.examType,
          specification: payload.specification,
          topic: payload.topic,
          totalRawQuestions,
          rawQuestions: rawQuestions.slice(0, 3),
        },
        null,
        2
      ).slice(0, MAX_AI_RESPONSE_LOG_TEXT)
    );
    return {
      error:
        totalRawQuestions === 0
          ? 'AI did not return any exam-practice questions.'
          : `AI returned ${totalRawQuestions} question(s), but none included enough usable question text, marks, answer guidance, and MCQ option data.`,
      status: 502,
    };
  }
  if (malformedCount > 0) {
    warnings.push(`Repaired the question set and discarded ${malformedCount} malformed item(s).`);
  }
  if (uniqueQuestions.length < payload.questionCount) {
    warnings.push(`Generated ${uniqueQuestions.length} unique questions out of requested ${payload.questionCount}.`);
  }

  onStage('finalising');
  const missingFigureReference = uniqueQuestions.some((question) => referencesFigure(question.question) && !question.figureUrl);
  const withFigures = applyFigureReferences(uniqueQuestions, figureUrls).questions;
  if (missingFigureReference && figureUrls.length === 0) {
    warnings.push('Some questions reference a figure, but no figure URL was provided.');
  }
  const sourceMaterial = txt(
    normalizeMathNotation(safe(aiResult.generated.sourceMaterial || sourceMaterialItems[0] || ''), payload.subject),
    12000
  );

  return {
    questionCount: withFigures.length,
    questions: withFigures,
    sourceMaterial,
    sources: getSources(withFigures),
    usedOnlineResources: aiResult.usedOnlineResources,
    warnings,
  };
}

export async function POST(request: Request) {
  const timer = createStageTimer('generate-questions');
  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await timer.step('authMs', () => getSessionUser(supabase));
    if (authError || !authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const rawBody = await readExamBody(request);
    if (!rawBody) return NextResponse.json({ error: 'Invalid question request.' }, { status: 400 });
    const problem = checkQuestionRequest(rawBody);
    if (problem) return NextResponse.json({ error: problem.error }, { status: problem.status });
    const { allowed } = await timer.step('rateLimitMs', () => checkAiRateLimit(supabase, 'generateQuestions'));
    if (!allowed) return NextResponse.json({ error: 'Daily AI usage limit reached. Try again tomorrow.' }, { status: 429 });

    const result = await generateQuestionSet(rawBody, { supabase, userId: authData.user.id, timer });

    if (isGenerationFailure(result)) {
      timer.done({ failed: true, status: result.status, error: result.error.slice(0, 200) });
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    timer.done({ requested: rawBody.questionCount, produced: result.questionCount, subject: rawBody.subject });
    return NextResponse.json({ success: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to generate questions.';
    timer.done({ failed: true, error: message.slice(0, 200) });
    console.error('[generate-questions] failed', err);
    return NextResponse.json({ error: 'Failed to generate questions. Please try again.' }, { status: 500 });
  }
}
