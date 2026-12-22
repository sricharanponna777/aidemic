import { normalizeInsightLabel } from '@/lib/weaknesses';
import { pickBestSubtopic, type SubtopicCandidate } from './subtopicMatch';

/**
 * Placing a weak spot on the curriculum.
 *
 * A weakness tag is free text from marking ("Osmosis and ion movement"). Smart
 * Practice's topic field accepts only the course's seeded topics, and its subtopic
 * field offers that topic's seeded subtopics, so a tag pasted into either is
 * refused or matches nothing. This finds the topic and subtopic rows the tag
 * belongs to, using only steps that need no model; the route falls back to the
 * subtopic classifier when these find nothing.
 */

export type SpecTopic = { name: string; subtopics: SubtopicCandidate[] };
/** Names exactly as the topics and subtopics tables hold them. */
export type WeakSpotPlace = { topic: string; subtopic: string | null };
/** A marked question's first weakness tag (`mastery_events.raw_weakness_text`) and the subtopic it was filed under. */
export type TagEvidence = { subtopicId: string; text: string };

const key = (value: string) => normalizeInsightLabel(value).toLowerCase();

/** Every subtopic of the specification, labelled with its topic for a closed-set choice. */
export function labelledSubtopics(topics: SpecTopic[]): SubtopicCandidate[] {
  return topics.flatMap((topic) => topic.subtopics.map((s) => ({ id: s.id, name: topic.name + ' — ' + s.name })));
}

export function placeSubtopic(topics: SpecTopic[], subtopicId: string): WeakSpotPlace | null {
  for (const topic of topics) {
    const subtopic = topic.subtopics.find((s) => s.id === subtopicId);
    if (subtopic) return { topic: topic.name, subtopic: subtopic.name };
  }
  return null;
}

/**
 * Cheapest first: the tag is a subtopic's or a topic's own name; the student's own
 * marked questions that produced this tag were filed under a subtopic (the most
 * frequent wins, ties to the most recent, so pass evidence newest first); or the
 * tag shares a subtopic name's distinctive words. Null when none of these is sure.
 */
export function matchWeakSpot(topics: SpecTopic[], tag: string, evidence: TagEvidence[]): WeakSpotPlace | null {
  const wanted = key(tag);
  if (!wanted) return null;
  for (const topic of topics) {
    const subtopic = topic.subtopics.find((s) => key(s.name) === wanted);
    if (subtopic) return { topic: topic.name, subtopic: subtopic.name };
  }
  const topic = topics.find((t) => key(t.name) === wanted);
  if (topic) return { topic: topic.name, subtopic: null };

  const counts = new Map<string, number>();
  for (const row of evidence) {
    if (key(row.text) === wanted && placeSubtopic(topics, row.subtopicId))
      counts.set(row.subtopicId, (counts.get(row.subtopicId) ?? 0) + 1);
  }
  // A Map keeps insertion order, so on a tie the first (most recent) subtopic stays.
  let best: string | null = null;
  for (const [id, count] of counts) if (!best || count > counts.get(best)!) best = id;
  if (best) return placeSubtopic(topics, best);

  const lexical = pickBestSubtopic(
    topics.flatMap((t) => t.subtopics),
    tag
  );
  return lexical ? placeSubtopic(topics, lexical.id) : null;
}
