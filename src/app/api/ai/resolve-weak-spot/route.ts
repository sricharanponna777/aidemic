import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase-server';
import { getSessionUser } from '@/lib/sessionUser';
import { readJsonObject } from '@/lib/requestBody';
import { checkAiRateLimit } from '@/lib/ai/rateLimit';
import { classifyQuestionsToSubtopics } from '@/lib/ai/classifySubtopic';
import {
  labelledSubtopics,
  matchWeakSpot,
  placeSubtopic,
  type SpecTopic,
  type TagEvidence,
} from '@/lib/curriculum/weakSpot';

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const uuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

/** Evidence older than this many of the student's tagged answers is not worth reading. */
const EVIDENCE_ROWS = 500;

type Place = { subjectId: string | null; topic: string | null; subtopic: string | null };
const unplaced = (subjectId: string | null): Place => ({ subjectId, topic: null, subtopic: null });

/**
 * Where a weak spot sits in one of the student's courses, as the topic and subtopic
 * names Smart Practice's fields accept. Takes `{ subtopicId }` for a weak spot the
 * Learning Spine already filed, or `{ subjectId, weakness }` for a marking tag, and
 * answers with nulls rather than a guess when nothing fits.
 */
export async function POST(request: Request) {
  try {
    const supabase = await createClient();
    const { data: authData, error: authError } = await getSessionUser(supabase);
    if (authError || !authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    const userId = authData.user.id;

    const read = await readJsonObject(request);
    if (read.error) return read.error;
    const body = read.body as { subtopicId?: unknown; subjectId?: unknown; weakness?: unknown };
    const weakness = typeof body.weakness === 'string' ? body.weakness.trim().slice(0, 120) : '';
    if (!uuid(body.subtopicId) && !(uuid(body.subjectId) && weakness))
      return NextResponse.json({ error: 'Send a subtopic, or a subject and a weakness.' }, { status: 400 });

    // The course the topics come from: the student's own subject, or the one on the subtopic's specification.
    let subjectId: string | null = null;
    let specificationId: string | null = null;
    if (uuid(body.subtopicId)) {
      const { data, error } = await supabase
        .from('subtopics')
        .select('topics!inner(specification_id)')
        .eq('id', body.subtopicId)
        .maybeSingle();
      if (error) throw error;
      specificationId = (data?.topics as unknown as { specification_id: string } | undefined)?.specification_id ?? null;
      if (!specificationId) return NextResponse.json(unplaced(null));
      const subject = await supabase
        .from('student_subjects')
        .select('id')
        .eq('user_id', userId)
        .eq('specification_id', specificationId)
        .limit(1)
        .maybeSingle();
      if (subject.error) throw subject.error;
      subjectId = subject.data?.id ?? null;
    } else {
      const subject = await supabase
        .from('student_subjects')
        .select('id, specification_id')
        .eq('user_id', userId)
        .eq('id', body.subjectId)
        .maybeSingle();
      if (subject.error) throw subject.error;
      if (!subject.data) return NextResponse.json({ error: 'Subject not found.' }, { status: 404 });
      subjectId = subject.data.id;
      specificationId = subject.data.specification_id;
    }
    if (!specificationId) return NextResponse.json(unplaced(subjectId));

    const res = await supabase
      .from('topics')
      .select('name, subtopics(id, name, order_index)')
      .eq('specification_id', specificationId)
      .order('order_index');
    if (res.error) throw res.error;
    const topics: SpecTopic[] = (res.data ?? []).map((t) => ({
      name: t.name,
      subtopics: [...(t.subtopics ?? [])]
        .sort((a, b) => a.order_index - b.order_index)
        .map((s) => ({ id: s.id, name: s.name })),
    }));

    if (uuid(body.subtopicId)) {
      const place = placeSubtopic(topics, body.subtopicId);
      return NextResponse.json(place ? { subjectId, ...place } : unplaced(subjectId));
    }
    // English Literature's set texts are not in the topics table, so there is nothing to place a tag on.
    if (!topics.some((t) => t.subtopics.length)) return NextResponse.json(unplaced(subjectId));

    const events = await supabase
      .from('mastery_events')
      .select('subtopic_id, raw_weakness_text, subtopics!inner(topics!inner(specification_id))')
      .eq('user_id', userId)
      .eq('subtopics.topics.specification_id', specificationId)
      .not('raw_weakness_text', 'is', null)
      .order('created_at', { ascending: false })
      .limit(EVIDENCE_ROWS);
    if (events.error) throw events.error;
    const evidence: TagEvidence[] = (events.data ?? []).map((row) => ({
      subtopicId: row.subtopic_id as string,
      text: row.raw_weakness_text as string,
    }));

    const matched = matchWeakSpot(topics, weakness, evidence);
    if (matched) return NextResponse.json({ subjectId, ...matched });

    // Nothing cheaper was sure: choose from the specification's own subtopics, which
    // cannot invent one. Charged only now, so a tag that matched cost nothing.
    const { allowed } = await checkAiRateLimit(supabase, 'resolveWeakSpot');
    if (!allowed) return NextResponse.json({ error: 'Daily AI usage limit reached. Try again tomorrow.' }, { status: 429 });
    const { subtopicIds, error } = await classifyQuestionsToSubtopics(labelledSubtopics(topics), [weakness]);
    if (error) console.warn('[resolve-weak-spot] classification:', error);
    const place = subtopicIds[0] ? placeSubtopic(topics, subtopicIds[0]) : null;
    return NextResponse.json(place ? { subjectId, ...place } : unplaced(subjectId));
  } catch (error) {
    console.error('[resolve-weak-spot] failed', error);
    return NextResponse.json({ error: 'Could not place this weak spot. Please retry.' }, { status: 500 });
  }
}
