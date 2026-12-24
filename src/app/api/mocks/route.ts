import { createClient } from '@/lib/supabase-server';
import { readExamBody } from '@/lib/ai/readExamBody';
import { createAdminClient } from '@/lib/supabase-admin';
import {
  datesProblem,
  MIN_MINUTES,
  outOfOrder,
  parsePapers,
  pendingPaper,
  scheduleDate,
  sittable,
  uuid,
} from '@/lib/mocks/model';
import type { Paper } from '@/lib/mocks/model';
import {
  courseTopics,
  loadMock,
  MockError,
  printRun,
  studentView,
  transition,
  updateMock,
} from '@/lib/mocks/server';
import { findIrrelevantAnswers } from '@/lib/ai/answerRelevance';
import { checkAiRateLimit } from '@/lib/ai/rateLimit';
import { irrelevantAnswerMessage } from '@/lib/lowEffort';
import { answerToText } from '@/lib/richText';
import { generateMock } from '@/lib/mocks/generate';
import { removeRunAudio } from '@/lib/mocks/listening';
import { buildFullPaper, buildFullPapers, resolveFullMock, sameFullPaper } from '@/lib/mocks/full';
import { getSavedSpecName, type UserSubject } from '@/lib/ai/subjectConfig';
import type { Topic } from '@/lib/mocks/model';

export const maxDuration = 300;

/** The course's real papers on its syllabus, or a refusal that says why there are none. */
function fullTemplate(course: UserSubject, topics: Topic[]) {
  const resolved = resolveFullMock(course, topics);
  if ('template' in resolved) return resolved.template;
  // A table name the seeded syllabus lacks is a data bug, not a student error.
  if (resolved.missing) console.error('[mocks] full mock does not resolve', getSavedSpecName(course), resolved.missing);
  throw new MockError(resolved.reason, 409);
}

async function handle(request: Request) {
  try {
    const db = await createClient();
    const {
      data: { user },
      error,
    } = await db.auth.getUser();
    if (error || !user) throw new MockError('Sign in to use mocks.', 401);
    const profile = await db.from('user_profiles').select('role').eq('id', user.id).maybeSingle();
    if (profile.error) throw profile.error;
    if (!profile.data || (profile.data.role && profile.data.role !== 'student'))
      throw new MockError('Mocks are available to students.', 403);
    const admin = createAdminClient();
    if (request.method === 'GET') {
      const query = new URL(request.url).searchParams;
      const id = query.get('id');
      const subject = query.get('subject');
      if (subject !== null) {
        if (!uuid(subject)) throw new MockError('Invalid subject.');
        const { course, topics } = await courseTopics(db, user.id, subject);
        return Response.json(query.get('full') === '1' ? fullTemplate(course, topics) : topics);
      }
      if (id !== null) {
        if (!uuid(id)) throw new MockError('Invalid mock.');
        return Response.json(studentView(await loadMock(admin, user.id, id)));
      }
      const result = await admin
        .from('timed_mocks')
        .select('id,title,student_subject_id,version,in_progress,kind,papers')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false });
      if (result.error) throw result.error;
      // Only the papers' dates leave: the list has no use for their topics.
      return Response.json(
        result.data.map(({ papers, ...mock }) => ({
          ...mock,
          schedule: (papers as Paper[]).flatMap((p) => (p.date ? [{ paper: p.name, date: p.date }] : [])),
        }))
      );
    }
    const body = await readExamBody(request);
    if (!body) throw new MockError('Invalid request.');
    const receivedAt = Date.now();
    const { action, id, version, paperId, runId } = body;
    // A mock is fixed once it is created: it can be sat, but never edited or deleted. Only a
    // paper created without topics is still open, for `topics` below to finish.
    if (action === 'save') {
      if (id) throw new MockError('A mock cannot be changed once it is created.', 409);
      if (!uuid(body.student_subject_id)) throw new MockError('Choose a subject.');
      const { topics, course } = await courseTopics(db, user.id, body.student_subject_id);
      const papers = parsePapers(body.papers, topics, course);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!papers || !title || title.length > 100)
        throw new MockError('Check the mock name, papers and syllabus.');
      // A paper may wait for its topics until its turn comes, but one whose topics give it no
      // question could never be sat, and nor could any paper after it.
      const chosen = papers.filter((paper) => paper.selected.length > 0);
      if (!chosen.length) throw new MockError('Choose the topics for at least one paper before saving the mock.');
      if (chosen.some((paper) => !sittable(topics, paper, course)))
        throw new MockError('Some selected topics give a paper no questions. Choose more before saving the mock.');
      const result = await admin
        .from('timed_mocks')
        .insert({ user_id: user.id, student_subject_id: body.student_subject_id, title, papers })
        .select('id')
        .single();
      if (result.error) throw result.error;
      return Response.json(studentView(await loadMock(admin, user.id, result.data.id)));
    }
    if (action === 'create-full') {
      // The papers are built here from the course's real papers. The client sends only a
      // title and the option topics the student studied.
      if (!uuid(body.student_subject_id)) throw new MockError('Choose a subject.');
      const { topics, course } = await courseTopics(db, user.id, body.student_subject_id);
      const papers = buildFullPapers(fullTemplate(course, topics), topics, body.choices);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!title || title.length > 100) throw new MockError('Give the mock a name of up to 100 characters.');
      if (!papers) throw new MockError('Choose your options for every paper.');
      // A paper with its real exam date keeps it. Only one without (its series is over)
      // takes the student's, sent one per paper in the template's order.
      const dates = body.dates == null ? [] : Array.isArray(body.dates) ? body.dates.map(scheduleDate) : [undefined];
      if (dates.length > papers.length || dates.includes(undefined))
        throw new MockError('Choose a real date for each paper.');
      papers.forEach((paper, i) => {
        if (!paper.date && dates[i]) paper.date = dates[i];
      });
      const order = datesProblem(papers);
      if (order) throw new MockError(order);
      const result = await admin
        .from('timed_mocks')
        .insert({ user_id: user.id, student_subject_id: body.student_subject_id, title, papers, kind: 'full' })
        .select('id')
        .single();
      if (result.error) throw result.error;
      return Response.json(studentView(await loadMock(admin, user.id, result.data.id)));
    }
    if (
      action !== 'topics' &&
      action !== 'generate' &&
      action !== 'print' &&
      action !== 'start' &&
      action !== 'answers' &&
      action !== 'submit'
    )
      throw new MockError('Unknown action.');
    if (!uuid(id) || !Number.isInteger(version)) throw new MockError('Invalid mock.');
    const mock = await loadMock(admin, user.id, id);
    if (version !== mock.version) throw new MockError('This mock has changed. Reopen it to continue.', 409);
    if (action !== 'answers' && action !== 'submit' && pendingPaper(mock))
      throw new MockError('Please finish your current paper first.', 409);
    const paper = mock.papers.find((p) => p.id === paperId);
    if (!paper) throw new MockError('Paper not found.', 404);
    const run = mock.runs[paper.id];
    // A paper regenerated before anyone opened it leaves recordings nothing points at.
    const replaced = action === 'generate' && run?.state === 'ready' ? run : undefined;
    if (action === 'topics' || action === 'generate' || action === 'start' || action === 'print') {
      const reason = outOfOrder(mock, paper.id);
      if (reason) throw new MockError(reason, 409);
    }
    if (action === 'topics') {
      if (mock.kind === 'full' || paper.selected.length || run)
        throw new MockError('This paper’s topics are already set.', 409);
      const { topics, course } = await courseTopics(db, user.id, mock.student_subject_id);
      const { minutes, totalMarks, selected } = body;
      const chosen = parsePapers([{ ...paper, minutes, totalMarks, selected }], topics, course)?.[0];
      if (!chosen || !sittable(topics, chosen, course))
        throw new MockError('Check the paper’s topics, time and marks.');
      Object.assign(paper, chosen);
    } else if (action === 'generate' && mock.kind === 'full') {
      const { topics, course } = await courseTopics(db, user.id, mock.student_subject_id);
      const resolved = resolveFullMock(course, topics);
      const view = 'template' in resolved ? resolved.template.papers.find((p) => p.real === paper.real) : undefined;
      const rebuilt = view && buildFullPaper(view, topics, paper.choices);
      if (!view || !rebuilt || !sameFullPaper(paper, rebuilt))
        throw new MockError(
          "This course's syllabus has changed since the mock was created. Create a new full mock to sit it.",
          409
        );
      mock.runs[paper.id] = await generateMock(db, user.id, course, topics, paper, view);
    } else if (action === 'generate') {
      const { topics, course } = await courseTopics(db, user.id, mock.student_subject_id);
      // Mocks saved when 30 minutes was offered cannot be edited, so their papers keep that time.
      const minutes = paper.minutes === 30 ? MIN_MINUTES : paper.minutes;
      if (!parsePapers([{ ...paper, minutes }], topics, course))
        throw new MockError('Your syllabus has changed. Review your selections.');
      mock.runs[paper.id] = await generateMock(db, user.id, course, topics, paper);
    } else if (action === 'print') {
      if (!run || run.id !== runId) throw new MockError('Attempt not found.', 404);
      const printed = await printRun(admin, user.id, mock, paper, run);
      try {
        await updateMock(admin, user.id, mock);
      } catch (error) {
        // A sheet no run points at would only turn up in the practice tray, as a mock
        // the student cannot find again from their mocks.
        await admin.from('printed_papers').delete().eq('id', printed).eq('user_id', user.id);
        throw error;
      }
      return Response.json(studentView(mock));
    } else {
      if (!run || run.id !== runId) throw new MockError('Attempt not found.', 404);
      transition(run, paper, action, body.answers, action === 'start' ? Date.now() : receivedAt);
      // Checked here rather than when marking, because a submitted paper cannot be edited. Early,
      // the submit is refused and the sitting goes on; once time is up the paper stays unmarked.
      // A student out of AI requests is not checked: mark-answers refuses them anyway.
      if (
        action === 'submit' &&
        run.state === 'locked' &&
        run.questions.some((q) => q.questionType === 'open') &&
        (await checkAiRateLimit(db, 'markAnswers')).allowed
      ) {
        const irrelevant = await findIrrelevantAnswers(run.questions, run.answers.map(answerToText));
        if (irrelevant.length > 0) {
          if (receivedAt < run.deadline) throw new MockError(irrelevantAnswerMessage(irrelevant), 422);
          run.state = 'unanswered';
        }
      }
    }
    await updateMock(admin, user.id, mock);
    if (replaced) await removeRunAudio(user.id, replaced);
    return Response.json(studentView(mock));
  } catch (error) {
    if (error instanceof MockError) return Response.json({ error: error.message }, { status: error.status });
    console.error('[mocks] request failed', error);
    return Response.json({ error: 'Could not complete the mock request. Please retry.' }, { status: 500 });
  }
}
export const GET = handle;
export const POST = handle;
