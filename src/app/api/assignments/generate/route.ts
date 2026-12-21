import { NextResponse, after } from 'next/server';
import { createClient } from '@/lib/supabase-server';
import { getSessionUser } from '@/lib/sessionUser';
import { createAdminClient } from '@/lib/supabase-admin';
import {
  checkQuestionRequest,
  generateQuestionSet,
  isGenerationFailure,
  type GenerateQuestionsPayload,
  type GenerationStage,
} from '@/app/api/ai/generate-questions/route';
import { checkAiRateLimit } from '@/lib/ai/rateLimit';
import { clampCount } from '@/lib/ai/validation';
import { readJsonObject } from '@/lib/requestBody';
import { createStageTimer } from '@/lib/ai/timing';
import { txt } from '@/lib/ai/text';

/**
 * Background assignment generation.
 *
 * Creating an assignment used to block the teacher's browser for the full
 * ~74-second pipeline. This route validates the request, writes a job row, and
 * returns the job id immediately; generation then runs in `after()`, which keeps
 * the invocation alive past the response, and reports its stage onto the job row
 * for the browser to poll.
 *
 * The trade this makes: `after()` is still the same serverless invocation, so
 * the work does not survive the platform killing the function. What it does buy
 * is that the work no longer depends on the *browser* staying connected -- the
 * teacher can navigate away, and a completed job is still there when they
 * return. A durable queue would be the next step and needs no schema change:
 * the job row already is the queue entry.
 */

// Generation measured ~74s; leave headroom for spec validation plus a backfill
// pass before the platform kills the invocation mid-write.
export const maxDuration = 300;

type CreateJobBody = {
  classId?: string;
  topicId?: string;
  subtopicId?: string;
  learningObjectiveId?: string;
  title?: string;
  description?: string;
  dueDate?: string;
  allowReattempts?: boolean;
  /** Everything generation itself needs; validated by generateQuestionSet. */
  generation?: GenerateQuestionsPayload;
};

/** Job statuses that map 1:1 onto a generation stage. */
const STAGE_STATUS: Record<GenerationStage, string> = {
  validating: 'validating',
  generating: 'generating',
  backfilling: 'backfilling',
  finalising: 'finalising',
};

export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await getSessionUser(supabase);
    if (authError || !authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const read = await readJsonObject(request);
    if (read.error) return read.error;
    const body = read.body as CreateJobBody;
    const classId = typeof body.classId === 'string' && UUID.test(body.classId) ? body.classId : '';
    if (!classId) return NextResponse.json({ error: 'A class is required.' }, { status: 400 });
    if (!body.generation || typeof body.generation !== 'object' || Array.isArray(body.generation)) {
      return NextResponse.json({ error: 'Generation details are required.' }, { status: 400 });
    }
    // Everything the saved row needs is checked now: these used to fail the insert after
    // the ~74 s generation had already run and been paid for.
    for (const key of ['topicId', 'subtopicId', 'learningObjectiveId'] as const) {
      const value = body[key];
      if (value !== undefined && value !== null && value !== '' && !(typeof value === 'string' && UUID.test(value))) {
        return NextResponse.json({ error: 'Invalid curriculum reference.' }, { status: 400 });
      }
    }
    const dueDate = parseDueDate(body.dueDate);
    if (dueDate === 'invalid') return NextResponse.json({ error: 'The due date is not a valid date.' }, { status: 400 });
    if (dueDate === 'past') return NextResponse.json({ error: 'The due date is in the past.' }, { status: 400 });
    const problem = checkQuestionRequest(body.generation);
    if (problem) return NextResponse.json({ error: problem.error }, { status: problem.status });

    // Ownership: the caller must be the teacher of this class. Checked with the
    // caller's own client, so RLS is doing the work rather than this comparison.
    const { data: classRow } = await supabase
      .from('classes')
      .select('id, teacher_id, teachers!inner ( user_id )')
      .eq('id', classId)
      .maybeSingle();
    const owner = classRow as unknown as { id: string; teacher_id: string; teachers: { user_id: string } | null } | null;
    if (!owner || owner.teachers?.user_id !== authData.user.id) {
      return NextResponse.json({ error: 'You do not teach this class.' }, { status: 403 });
    }

    // Charged at request time, not on completion: the AI spend happens either
    // way, and a teacher who closes the tab must not get a free retry.
    const { allowed } = await checkAiRateLimit(supabase, 'generateQuestions');
    if (!allowed) {
      return NextResponse.json({ error: 'Daily AI usage limit reached. Try again tomorrow.' }, { status: 429 });
    }

    const admin = createAdminClient();
    const { data: jobRow, error: jobError } = await admin
      .from('assignment_generation_jobs')
      .insert({
        teacher_id: owner.teacher_id,
        class_id: classId,
        requested_by: authData.user.id,
        status: 'queued',
        request: body,
        // Stored alongside the request so the browser can pace the progress bar
        // against past runs of the same size; `request` itself is not readable
        // from there.
        question_count: clampCount(body.generation.questionCount, 1, 20, 6),
      })
      .select('id')
      .single();

    if (jobError || !jobRow) {
      console.error('[assignment-generate] could not create job', jobError);
      return NextResponse.json({ error: 'Could not start generation. Please try again.' }, { status: 500 });
    }

    const jobId = (jobRow as { id: string }).id;
    const userId = authData.user.id;

    after(() => runJob({ admin, supabase, jobId, userId, teacherId: owner.teacher_id, classId, body, dueDate }));

    return NextResponse.json({ success: true, jobId });
  } catch (err) {
    console.error('[assignment-generate] failed', err);
    return NextResponse.json({ error: 'Failed to start generation.' }, { status: 500 });
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A due date as the ISO timestamp to store, null for none, or why it was refused. A date
 * before today (UTC) is refused: an assignment due in the past is already overdue for
 * every student the moment it is published.
 */
function parseDueDate(value: unknown): string | null | 'invalid' | 'past' {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return 'invalid';
  const due = new Date(value);
  if (Number.isNaN(due.getTime())) return 'invalid';
  const today = new Date().toISOString().slice(0, 10);
  if (due.toISOString().slice(0, 10) < today) return 'past';
  return due.toISOString();
}

async function runJob({
  admin,
  supabase,
  jobId,
  userId,
  teacherId,
  classId,
  body,
  dueDate,
}: {
  admin: ReturnType<typeof createAdminClient>;
  supabase: Awaited<ReturnType<typeof createClient>>;
  jobId: string;
  userId: string;
  teacherId: string;
  classId: string;
  body: CreateJobBody;
  dueDate: string | null;
}) {
  const timer = createStageTimer('assignment-generate');
  const setStatus = (status: string, extra: Record<string, unknown> = {}) =>
    admin.from('assignment_generation_jobs').update({ status, ...extra }).eq('id', jobId);

  /**
   * Stage updates are deliberately not awaited inside the pipeline -- doing so
   * would put a database round trip between every step of the very thing being
   * measured. They must still be *issued*, though: a Supabase query builder is
   * a lazy thenable, so `void builder` composes the request and never sends it.
   * That left every job reading `queued` right up until it finished, which is
   * the one thing a progress display must never do.
   *
   * Chained rather than fired in parallel, because two in-flight updates can
   * land in either order and would park the teacher on a stage the job has
   * already left.
   */
  let stageWrites: Promise<void> = Promise.resolve();
  const reportStage = (status: string) => {
    stageWrites = stageWrites.then(() =>
      setStatus(status).then(
        ({ error }) => {
          if (error) console.error('[assignment-generate] stage update failed', status, error);
        },
        (err: unknown) => console.error('[assignment-generate] stage update failed', status, err)
      )
    );
  };

  /**
   * Write a terminal status. Waits for the queued stage writes first so a late
   * `generating` cannot overwrite `completed` and strand the browser polling a
   * job that has already finished.
   */
  const settle = async (status: string, extra: Record<string, unknown> = {}) => {
    await stageWrites;
    await setStatus(status, extra);
  };

  const fail = async (message: string) => {
    timer.done({ jobId, failed: true, error: message.slice(0, 200) });
    await settle('failed', { error: txt(message, 500) });
  };

  try {
    const result = await generateQuestionSet(body.generation!, {
      supabase,
      userId,
      timer,
      onStage: (stage) => reportStage(STAGE_STATUS[stage]),
    });

    if (isGenerationFailure(result)) {
      await fail(result.error);
      return;
    }

    await settle('saving');

    const { data: assignmentRow, error: insertError } = await timer.step('assignmentInsertMs', () =>
      admin
        .from('assignments')
        .insert({
          class_id: classId,
          teacher_id: teacherId,
          title: txt(body.title, 200) || txt(body.generation!.topic, 200) || 'Practice',
          description: txt(body.description, 2000) || null,
          topic_id: body.topicId || null,
          subtopic_id: body.subtopicId || null,
          learning_objective_id: body.learningObjectiveId || null,
          assignment_type: 'practice',
          due_date: dueDate,
          questions_payload: result.questions,
          source_material: result.sourceMaterial || null,
          allow_reattempts: !!body.allowReattempts,
        })
        .select('id')
        .single()
    );

    if (insertError || !assignmentRow) {
      // The database's own message would reach the teacher through the job row.
      console.error('[assignment-generate] insert failed', insertError);
      await fail('Questions were generated but the assignment could not be saved.');
      return;
    }

    timer.done({ jobId, produced: result.questionCount, warnings: result.warnings.length });
    await settle('completed', {
      assignment_id: (assignmentRow as { id: string }).id,
      warnings: result.warnings,
    });
  } catch (err) {
    await fail(err instanceof Error ? err.message : 'Generation failed.');
  }
}
