import { createClient } from '@/lib/supabase-server';
import { readExamBody } from '@/lib/ai/readExamBody';
import { createAdminClient } from '@/lib/supabase-admin';
import { parsePapers, pendingPaper, uuid } from '@/lib/mocks/model';
import {
  courseTopics,
  loadMock,
  MockError,
  retainRuns,
  studentView,
  transition,
  updateMock,
} from '@/lib/mocks/server';
import { generateMock } from '@/lib/mocks/generate';

export const maxDuration = 300;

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
        return Response.json((await courseTopics(db, user.id, subject)).topics);
      }
      if (id !== null) {
        if (!uuid(id)) throw new MockError('Invalid mock.');
        return Response.json(studentView(await loadMock(admin, user.id, id)));
      }
      const result = await admin
        .from('timed_mocks')
        .select('id,title,student_subject_id,version,in_progress')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false });
      if (result.error) throw result.error;
      return Response.json(result.data);
    }
    const body = await readExamBody(request);
    if (!body) throw new MockError('Invalid request.');
    const receivedAt = Date.now();
    const { action, id, version, paperId, runId } = body;
    if (action === 'save' && !id) {
      if (!uuid(body.student_subject_id)) throw new MockError('Choose a subject.');
      const { topics, course } = await courseTopics(db, user.id, body.student_subject_id);
      const papers = parsePapers(body.papers, topics, course);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!papers || !title || title.length > 100)
        throw new MockError('Check the mock name, papers and syllabus.');
      const result = await admin
        .from('timed_mocks')
        .insert({ user_id: user.id, student_subject_id: body.student_subject_id, title, papers })
        .select('id')
        .single();
      if (result.error) throw result.error;
      return Response.json(studentView(await loadMock(admin, user.id, result.data.id)));
    }
    if (!uuid(id) || !Number.isInteger(version)) throw new MockError('Invalid mock.');
    const mock = await loadMock(admin, user.id, id);
    if (version !== mock.version) throw new MockError('This mock has changed. Reopen it to continue.', 409);
    if (action !== 'answers' && action !== 'submit' && pendingPaper(mock))
      throw new MockError('Finish your current paper first.', 409);
    if (action === 'delete') {
      const { data, error } = await admin
        .from('timed_mocks')
        .delete()
        .eq('user_id', user.id)
        .eq('id', id)
        .eq('version', mock.version)
        .eq('in_progress', false)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new MockError('This mock changed. Refresh the list before deleting it.', 409);
      return Response.json(data);
    }
    if (action === 'save') {
      const { topics, course } = await courseTopics(db, user.id, mock.student_subject_id);
      const papers = parsePapers(body.papers, topics, course);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      if (!papers || !title || title.length > 100)
        throw new MockError('Check paper names and selections against your current syllabus.');
      mock.runs = retainRuns(mock, papers);
      mock.title = title;
      mock.papers = papers;
    } else {
      const paper = mock.papers.find((p) => p.id === paperId);
      if (!paper) throw new MockError('Paper not found.', 404);
      const run = mock.runs[paper.id];
      if (action === 'generate') {
        const { topics, course } = await courseTopics(db, user.id, mock.student_subject_id);
        if (!parsePapers([paper], topics, course))
          throw new MockError('Your syllabus has changed. Review your selections.');
        mock.runs[paper.id] = await generateMock(db, user.id, course, topics, paper);
      } else if (action === 'start' || action === 'answers' || action === 'submit') {
        if (!run || run.id !== runId) throw new MockError('Attempt not found.', 404);
        transition(run, paper, action, body.answers, action === 'start' ? Date.now() : receivedAt);
      } else throw new MockError('Unknown action.');
    }
    await updateMock(admin, user.id, mock);
    return Response.json(studentView(mock));
  } catch (error) {
    if (error instanceof MockError) return Response.json({ error: error.message }, { status: error.status });
    console.error('[mocks] request failed', error);
    return Response.json({ error: 'Could not complete the mock request. Please retry.' }, { status: 500 });
  }
}
export const GET = handle;
export const POST = handle;
