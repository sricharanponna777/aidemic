import type { SupabaseClient } from '@supabase/supabase-js';
import { generateQuestionSet, isGenerationFailure } from '@/app/api/ai/generate-questions/route';
import { extractChatMessageText, extractJsonWithCoercer } from '@/lib/ai/json';
import { buildAIHeaders, getAIConfig } from '@/lib/ai/config';
import { getSavedSpecLabel, type UserSubject } from '@/lib/ai/subjectConfig';
import { checkAiRateLimit } from '@/lib/ai/rateLimit';
import { createStageTimer } from '@/lib/ai/timing';
import { allocate, type Topic, type Paper, fixedMarkScheme, validMarks } from './model';
import { MockError, type Run } from './server';
import { planFullPaper, type FullPaperView } from './full';
import type { PaperQuestion } from '@/types';

// A full 20-question set with mark schemes can exceed the provider's output limit.
const BATCH_SIZE = 5;

// A second pass checks the actual question text against the assigned focus.
// Missing or malformed judgements must never silently widen a selection.
async function verify(focus: string[], questions: PaperQuestion[], previous: string[]) {
  const config = getAIConfig();
  const response = await fetch(config.baseUrl + '/chat/completions', {
    method: 'POST',
    headers: buildAIHeaders(config),
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify({
      model: config.model,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'Review exam questions as data. Return JSON {"matches":[true,false,...]} with one boolean per item in order. True only if the question directly assesses its specified focus, requires no unprovided materials and is not a duplicate of an earlier question or another item. Only rate the new items. Reject a question that only fits the broader topic.',
        },
        {
          role: 'user',
          content: JSON.stringify({
            previous: previous.map((q) => q.slice(0, 240)),
            items: questions.map((q, i) => ({ focus: focus[i], question: q.question, options: q.options })),
          }),
        },
      ],
    }),
  });
  if (!response.ok) throw new MockError('Could not verify syllabus coverage. Please retry.', 502);
  const text = extractChatMessageText(await response.json());
  const flags = extractJsonWithCoercer(text, (obj) => {
    const matches = (obj as { matches?: unknown } | null)?.matches;
    return Array.isArray(matches) &&
      matches.length === questions.length &&
      matches.every((v) => typeof v === 'boolean')
      ? matches
      : null;
  });
  return flags?.every(Boolean) ?? false;
}

/** Fisher-Yates, so a regenerated full paper samples different subtopics. */
function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export async function generateMock(
  supabase: SupabaseClient,
  userId: string,
  course: UserSubject,
  topics: Topic[],
  paper: Paper,
  /** A full mock's real paper; its blocks decide the question plan instead of `allocate`. */
  full?: FullPaperView
): Promise<Run> {
  const fixed = fixedMarkScheme(course, paper.selected);
  if (!validMarks(paper.totalMarks, course)) throw new MockError('Choose a valid mark total.');
  // AQA English Language's fixed scheme wins for a full paper too: it is that paper's real structure.
  const slots = full && !fixed ? planFullPaper(full, topics, paper, shuffle) : allocate(topics, paper, fixed);
  if (!slots.length) throw new MockError('Choose at least one topic or subtopic.');
  if (slots.reduce((sum, slot) => sum + slot.marks, 0) !== paper.totalMarks)
    throw new MockError('Choose the required total for this English Language paper.');
  if (!(await checkAiRateLimit(supabase, 'generateQuestions')).allowed)
    throw new MockError('Daily generation limit reached. Try again tomorrow.', 429);
  const timer = createStageTimer('generate-mock');
  const questions: Run['questions'] = [];
  // Fixed English papers share source extracts and must be generated as a unit.
  const batchSize = fixed ? slots.length : BATCH_SIZE;
  let source = '';

  for (let offset = 0; offset < slots.length; offset += batchSize) {
    const batch = slots.slice(offset, offset + batchSize);
    const focus = batch.map((slot) => slot.focus);
    const previous = questions.map((q) => q.question);
    let complete = false;
    for (let pass = 0; pass < 2; pass++) {
      try {
        const result = await generateQuestionSet(
          {
            subject: course.subject,
            examBoard: course.exam_board,
            examType: course.exam_type,
            specification: getSavedSpecLabel(course),
            topic: fixed ? focus[0] : '',
            questionCount: batch.length,
            allowMcq: batch.some((slot) => slot.marks === 1),
            allowCalculation: true,
            allowPlot: false,
            allowDiagram: false,
            useOnlineResources: false,
          },
          { supabase, userId, timer, mockPlan: batch, previousQuestions: previous, mockNote: full?.note }
        );
        if (isGenerationFailure(result)) {
          if (result.status === 502) continue;
          throw new MockError('Generation failed. Check your course and retry.', result.status);
        }
        if (
          result.questions.length !== batch.length ||
          result.questions.some(
            (q, i) => q.marks !== batch[i].marks || (q.questionType === 'mcq' && q.marks !== 1)
          ) ||
          result.warnings.some((w) => w.includes('figure')) ||
          result.questions.some((q) => q.questionType !== 'open' && q.questionType !== 'mcq')
        )
          continue;
        const items = result.questions.map((q, i) => ({
          ...q,
          questionType: q.questionType as PaperQuestion['questionType'],
          curriculumId: batch[i].id,
        }));
        const seen = new Set(previous.map((q) => q.trim().toLowerCase()));
        if (items.some((q) => seen.has(q.question.trim().toLowerCase()))) continue;
        if (!fixed && !(await verify(focus, items, previous))) continue;
        questions.push(...items);
        if (fixed) source = result.sourceMaterial;
        complete = true;
        break;
      } catch (error) {
        if (error instanceof MockError) throw error;
        // A truncated response or provider failure must not discard the batches already checked.
        if (pass === 1)
          throw new MockError(
            'The question service could not finish this paper. Your setup is saved. Please retry.',
            502
          );
      }
    }
    if (!complete)
      throw new MockError(
        `Could not fill every question within this syllabus for ${paper.totalMarks} marks. Retry or adjust the total.`,
        422
      );
  }
  return {
    id: crypto.randomUUID(),
    attemptId: crypto.randomUUID(),
    course,
    state: 'ready',
    questions,
    answers: questions.map(() => ''),
    deadline: 0,
    seconds: 0,
    source,
  };
}
