import type { SupabaseClient } from '@supabase/supabase-js';
import { generateQuestionSet, isGenerationFailure } from '@/app/api/ai/generate-questions/route';
import { extractChatMessageText, extractJsonWithCoercer } from '@/lib/ai/json';
import { buildAIHeaders, getAIConfig } from '@/lib/ai/config';
import { getSavedSpecLabel, getSavedSpecName, type UserSubject } from '@/lib/ai/subjectConfig';
import { checkAiRateLimit } from '@/lib/ai/rateLimit';
import { createStageTimer } from '@/lib/ai/timing';
import { allocate, type Topic, type Paper, fixedMarkScheme, validMarks } from './model';
import { MockError, type Run } from './server';
import { planFullPaper, type FullPaperView, type Slot } from './full';
import { englishPaperFor, generateEnglishPaper } from './english';
import { writeListening } from './listening';
import type { RealListen } from './realPapers';
import { isNearRepeat } from '@/lib/ai/parts';
import type { StageTimer } from '@/lib/ai/timing';
import type { PaperQuestion } from '@/types';
import { objectiveMix, planObjectives } from '@/lib/ai/objectives';
import { withStatus } from '@/lib/questionMetadata';

// A whole paper with its mark schemes in one reply can exceed the provider's output limit.
const BATCH_SIZE = 5;
/** Batches written at once, so a paper takes about as long as its slowest batch, not their sum. */
const CONCURRENCY = 6;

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
            'Review exam questions as data. Return JSON {"matches":[true,false,...]} with one boolean per item in order. True only if the question directly assesses its specified focus, requires no unprovided materials and is not a duplicate of an earlier question or another item. A focus that links two topics ("... linked with ...") needs a question that draws on both. Only rate the new items. Reject a question that only fits the broader topic.',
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

/** `run` over `items`, at most `limit` at a time, results in order. Stops starting new ones after a failure. */
async function inTurns<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  let failed = false;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (!failed && next < items.length) {
        const i = next++;
        try {
          out[i] = await run(items[i]);
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    })
  );
  return out;
}

const sameQuestion = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase() || isNearRepeat(a, b);

/** Consecutive slots of one block format, and the paper index of the first. */
export type Segment = { note?: string; listen?: RealListen; slots: Slot[]; first: number };

/**
 * A paper's slots in runs that share a block's format (a language paper's translation, its
 * writing task, its listening section), so each is written with its own instructions. A
 * paper whose blocks carry no format, which is every paper but a language's, is one run, and
 * is batched exactly as before. A dictation is always a run of its own.
 */
export function segmentSlots(slots: Slot[]): Segment[] {
  const out: Segment[] = [];
  slots.forEach((slot, i) => {
    const last = out.at(-1);
    if (
      last &&
      last.note === slot.note &&
      JSON.stringify(last.listen) === JSON.stringify(slot.listen) &&
      !slot.listen?.dictation
    )
      last.slots.push(slot);
    else out.push({ note: slot.note, listen: slot.listen, slots: [slot], first: i });
  });
  return out;
}

type BatchContext = {
  supabase: SupabaseClient;
  userId: string;
  course: UserSubject;
  paper: Paper;
  /** The real paper a full mock's questions are for ("Paper 1"). */
  realPaper?: string;
  note?: string;
  timer: StageTimer;
};

/** One batch of a paper's slots, checked against its focus, or a MockError. */
async function writeBatch(ctx: BatchContext, batch: Slot[], previous: string[]): Promise<Run['questions']> {
  const { course } = ctx;
  const focus = batch.map((slot) => slot.focus);
  for (let pass = 0; pass < 2; pass++) {
    try {
      const result = await generateQuestionSet(
        {
          subject: course.subject,
          examBoard: course.exam_board,
          examType: course.exam_type,
          specification: getSavedSpecLabel(course),
          topic: '',
          questionCount: batch.length,
          allowMcq: batch.some((slot) => slot.marks === 1),
          allowCalculation: true,
          allowPlot: false,
          allowDiagram: false,
          useOnlineResources: false,
        },
        { supabase: ctx.supabase, userId: ctx.userId, timer: ctx.timer, mockPlan: batch, previousQuestions: previous, mockNote: ctx.note, mockPaper: ctx.realPaper }
      );
      if (isGenerationFailure(result)) {
        if (result.status === 502) continue;
        throw new MockError('Generation failed. Check your course and retry.', result.status);
      }
      if (
        result.questions.length !== batch.length ||
        result.questions.some((q, i) => q.marks !== batch[i].marks || (q.questionType === 'mcq' && q.marks !== 1)) ||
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
      if (!(await verify(focus, items, previous))) continue;
      return items.map((q) => withStatus(q, 'checked'));
    } catch (error) {
      if (error instanceof MockError) throw error;
      // A truncated response or provider failure gets the one retry; other batches keep their work.
      if (pass === 1)
        throw new MockError('The question service could not finish this paper. Your setup is saved. Please retry.', 502);
    }
  }
  throw new MockError(
    `Could not fill every question within this syllabus for ${ctx.paper.totalMarks} marks. Retry or adjust the total.`,
    422
  );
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
  // An English paper with its real tasks is written a section at a time, with its texts.
  const english = englishPaperFor(course, topics, paper, full);
  const planned = english ? [] : full && !fixed ? planFullPaper(full, topics, paper, shuffle) : allocate(topics, paper, fixed);
  // Each question's share of the assessment objectives, so the whole paper has the real balance.
  const mix = fixed ? null : objectiveMix({ name: getSavedSpecName(course) ?? '', tier: course.spec_tier ?? '', paper: full?.name });
  const splits = mix && planObjectives(planned.map((slot) => slot.marks), mix.weights);
  const slots: Slot[] = splits ? planned.map((slot, i) => ({ ...slot, objectives: splits[i] })) : planned;
  if (!english && !slots.length) throw new MockError('Choose at least one topic or subtopic.');
  if (!english && slots.reduce((sum, slot) => sum + slot.marks, 0) !== paper.totalMarks)
    throw new MockError('Choose the required total for this English Language paper.');
  if (!(await checkAiRateLimit(supabase, 'generateQuestions')).allowed)
    throw new MockError('Daily generation limit reached. Try again tomorrow.', 429);
  const timer = createStageTimer('generate-mock');
  // Known before writing: a listening section names its recordings' files by it.
  const runId = crypto.randomUUID();
  let questions: Run['questions'];
  let source = '';
  if (english) {
    ({ questions, source } = await generateEnglishPaper(supabase, userId, course, topics, paper, english, timer));
  } else {
    const noteOf = (segment: Segment) => [full?.note, segment.note].filter(Boolean).join(' ') || undefined;
    const jobs = segmentSlots(slots).flatMap((segment) => {
      const ctx: BatchContext = { supabase, userId, course, paper, realPaper: full?.name, note: noteOf(segment), timer };
      if (segment.listen) return [{ ctx, segment, batch: segment.slots, listen: true }];
      return Array.from({ length: Math.ceil(segment.slots.length / BATCH_SIZE) }, (_, i) => ({
        ctx,
        segment,
        batch: segment.slots.slice(i * BATCH_SIZE, (i + 1) * BATCH_SIZE),
        listen: false,
      }));
    });
    const written = await inTurns(jobs, CONCURRENCY, (job) =>
      job.listen
        ? writeListening(userId, runId, course, job.batch, job.segment.first, job.ctx.note ?? '', full?.name)
        : writeBatch(job.ctx, job.batch, [])
    );
    // Batches written at once cannot see each other. One that repeats an earlier batch is
    // written again, once, told every other question on the paper. A listening section is
    // left as it is: rewriting it would mean recording it again.
    for (let b = 1; b < written.length; b++) {
      if (jobs[b].listen) continue;
      const earlier = written.slice(0, b).flat().map((q) => q.question);
      if (written[b].some((q) => earlier.some((e) => sameQuestion(e, q.question))))
        written[b] = await writeBatch(
          jobs[b].ctx,
          jobs[b].batch,
          written.filter((_, i) => i !== b).flat().map((q) => q.question)
        );
    }
    questions = written.flat();
  }
  return {
    id: runId,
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
