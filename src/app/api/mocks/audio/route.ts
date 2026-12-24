import { createClient } from '@/lib/supabase-server';
import { createAdminClient } from '@/lib/supabase-admin';
import { getSessionUser } from '@/lib/sessionUser';
import { loadOwnedPaper } from '@/lib/papers/loadPaper';
import { MAX_QUESTIONS, uuid } from '@/lib/mocks/model';
import { loadMock, MockError } from '@/lib/mocks/server';
import { AUDIO_BUCKET } from '@/lib/mocks/listening';
import type { PaperQuestion } from '@/types';

/**
 * One listening question's recording, to its owner, from the private `mock-audio` bucket.
 *
 * - `?mock=<id>&paper=<paper id>&q=<index>`: a paper being sat on screen. Refused while the
 *   paper is only generated (`ready`), so the recordings of a paper nobody has opened stay
 *   out of reach, like its questions.
 * - `?sheet=<printed paper id>&q=<index>`: a mock paper printed to sit by hand.
 *
 * The recording's path is read from the stored question, never from the request.
 */
export async function GET(request: Request) {
  try {
    const db = await createClient();
    const { data } = await getSessionUser(db);
    if (!data.user) throw new MockError('Sign in to listen.', 401);
    const userId = data.user.id;
    const query = new URL(request.url).searchParams;
    const index = Number(query.get('q'));
    if (!Number.isInteger(index) || index < 0 || index >= MAX_QUESTIONS) throw new MockError('Invalid question.');
    const admin = createAdminClient();

    let questions: PaperQuestion[] = [];
    const sheet = query.get('sheet');
    if (sheet !== null) {
      if (!uuid(sheet)) throw new MockError('Invalid paper.');
      const paper = await loadOwnedPaper(admin, sheet, userId);
      if (!paper) throw new MockError('Paper not found.', 404);
      questions = (Array.isArray(paper.questions_payload) ? paper.questions_payload : []) as PaperQuestion[];
    } else {
      const mockId = query.get('mock');
      const paperId = query.get('paper') ?? '';
      if (!uuid(mockId)) throw new MockError('Invalid mock.');
      const mock = await loadMock(admin, userId, mockId!);
      const run = mock.runs[paperId];
      if (!run || run.state === 'ready') throw new MockError('Recording not found.', 404);
      questions = run.questions;
    }

    const path = questions[index]?.audio;
    if (typeof path !== 'string' || !path.startsWith(userId + '/')) throw new MockError('Recording not found.', 404);
    const file = await admin.storage.from(AUDIO_BUCKET).download(path);
    if (file.error || !file.data) throw new MockError('Recording not found.', 404);
    return new Response(file.data, {
      headers: {
        'Content-Type': 'audio/wav',
        'Content-Length': String(file.data.size),
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch (error) {
    if (error instanceof MockError) return Response.json({ error: error.message }, { status: error.status });
    console.error('[mocks/audio] request failed', error);
    return Response.json({ error: 'Could not load the recording. Please retry.' }, { status: 500 });
  }
}
