'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, GitBranch, GraduationCap, ListChecks, Radar } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/components/ToastProvider';
import { createClient } from '@/lib/supabase-client';
import { buttonStyles } from '@/components/ui/button';
import { EmptyState, PageHeader } from '@/components/ui/feedback';
import { Chip, Meter, MonoLabel, Panel, PanelHeading, Stat, StatusBar, Workspace, WorkspaceBody } from '@/components/ui/telemetry';
import { getSubjectLabel } from '@/lib/ai/subjectConfig';
import { mapStudentSubjectRow, STUDENT_SUBJECT_SELECT, type StudentSubjectRow } from '@/lib/ai/studentSubjects';
import { readStudentMastery, type SubtopicMastery } from '@/lib/mastery/read';
import { MASTERY_LABEL, masteryBadgeTone } from '@/lib/masteryTone';
import { SELF_RATINGS, type SelfRating } from '@/lib/mastery/fromSelfRating';
import { needsAttention, nextTopicIndex, pathState, summariseTopic, type PathState, type TopicProgress } from '@/lib/learningPath';

/**
 * The student's learning path through a specification, drawn as a tree:
 * subject → topics in specification order → subtopics.
 *
 * Red/amber/green self-rating is still the way in. It is the standard UK
 * revision technique and the only evidence source that costs a student one
 * click and no model call, which makes it the fastest way to turn an empty
 * knowledge map into a usable one.
 *
 * The measured band sits beside the buttons on purpose. Self-rating alone is a
 * student's opinion of themselves; shown next to what the app actually measured,
 * it becomes the one place they can see the two disagree. The colour of a node
 * follows `pathState`: measured evidence first, the self-rating only where
 * nothing has been measured.
 */

type SubjectRow = StudentSubjectRow & { specification_id: string | null };

type SubjectInfo = {
  id: string;
  label: string;
  specificationId: string;
};

type Topic = { id: string; name: string };
type Subtopic = { id: string; name: string; topicId: string };

const RATING_LABEL: Record<SelfRating, string> = {
  red: 'Red',
  amber: 'Amber',
  green: 'Green',
};

const RATING_HINT: Record<SelfRating, string> = {
  red: "Don't know it",
  amber: 'Shaky',
  green: 'Confident',
};

const STATE_LABEL: Record<PathState, string> = {
  strong: 'Strong',
  shaky: 'Shaky',
  weak: 'Weak',
  untouched: 'Not started',
};

const STATE_DOT: Record<PathState, string> = {
  strong: 'border-success bg-success',
  shaky: 'border-warning bg-warning',
  weak: 'border-danger bg-danger',
  untouched: 'border-strong bg-surface',
};

const STATE_SEGMENT: Record<PathState, string> = {
  strong: 'bg-success',
  shaky: 'bg-warning',
  weak: 'bg-danger',
  untouched: 'bg-strong/40',
};

const STATE_TONE: Record<PathState, 'success' | 'warning' | 'danger' | 'default'> = {
  strong: 'success',
  shaky: 'warning',
  weak: 'danger',
  untouched: 'default',
};

const ratingTone = (rating: SelfRating, selected: boolean): string => {
  if (!selected) return 'border-subtle bg-surface text-content-subtle hover:border-strong';
  switch (rating) {
    case 'green':
      return 'border-success bg-success-muted text-success';
    case 'amber':
      return 'border-warning bg-warning-muted text-warning';
    default:
      return 'border-danger bg-danger-muted text-danger';
  }
};

export default function ConfidencePage() {
  const { session } = useAuth();
  const { showToast } = useToast();
  const userId = session?.user?.id;

  const [subjects, setSubjects] = useState<SubjectInfo[]>([]);
  const [activeSubjectId, setActiveSubjectId] = useState<string>('');
  const [topics, setTopics] = useState<Topic[]>([]);
  const [subtopics, setSubtopics] = useState<Subtopic[]>([]);
  const [mastery, setMastery] = useState<Map<string, SubtopicMastery>>(new Map());
  const [ratings, setRatings] = useState<Map<string, SelfRating>>(new Map());
  // null until the student opens or closes something: until then the topic they
  // are up to is open, wherever ratings move it to.
  const [expanded, setExpanded] = useState<Set<string> | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingSpec, setIsLoadingSpec] = useState(false);
  const [saving, setSaving] = useState<Set<string>>(new Set());

  // Subjects, plus the mastery the spine already holds. Read with the browser
  // client throughout: every table here is covered by an `auth.uid() = user_id`
  // or public-reference-data SELECT policy, so RLS does the scoping.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    const load = async () => {
      setIsLoading(true);
      const supabase = createClient();

      const [{ data: subjectRows }, masteryRows] = await Promise.all([
        supabase
          .from('student_subjects')
          .select(`specification_id, ${STUDENT_SUBJECT_SELECT}`)
          .eq('user_id', userId)
          .order('created_at', { ascending: true }),
        // Explicit limit: readStudentMastery defaults to 200, which is sized for
        // picking a handful to practise. This page needs every row a student has,
        // or ratings they made earlier would silently vanish from the list.
        readStudentMastery(supabase, userId, { limit: 2000 }),
      ]);
      if (cancelled) return;

      const infos = ((subjectRows ?? []) as unknown as SubjectRow[])
        .filter((row) => row.specification_id)
        .map((row) => ({
          id: row.id,
          label: getSubjectLabel(mapStudentSubjectRow(row).subject),
          specificationId: row.specification_id as string,
        }));

      setSubjects(infos);
      setActiveSubjectId((current) => current || infos[0]?.id || '');
      setMastery(new Map(masteryRows.map((row) => [row.subtopicId, row])));
      setRatings(
        new Map(
          masteryRows
            .filter((row): row is SubtopicMastery & { selfRating: SelfRating } => row.selfRating !== null)
            .map((row) => [row.subtopicId, row.selfRating])
        )
      );
      setIsLoading(false);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const activeSubject = useMemo(
    () => subjects.find((subject) => subject.id === activeSubjectId) ?? null,
    [subjects, activeSubjectId]
  );

  // The specification tree. Subtopics are fetched for the whole specification in
  // one query rather than per expanded topic: a spec is a few dozen topics, and
  // one round trip beats a request every time a student opens a row.
  useEffect(() => {
    if (!activeSubject) return;
    let cancelled = false;

    const load = async () => {
      setIsLoadingSpec(true);
      const supabase = createClient();

      const { data: topicRows } = await supabase
        .from('topics')
        .select('id, name')
        .eq('specification_id', activeSubject.specificationId)
        .order('order_index');
      if (cancelled) return;

      const loadedTopics = (topicRows ?? []) as Topic[];
      setTopics(loadedTopics);
      setExpanded(null);

      if (loadedTopics.length === 0) {
        setSubtopics([]);
        setIsLoadingSpec(false);
        return;
      }

      const { data: subtopicRows } = await supabase
        .from('subtopics')
        .select('id, name, topic_id')
        .in(
          'topic_id',
          loadedTopics.map((topic) => topic.id)
        )
        .order('order_index');
      if (cancelled) return;

      setSubtopics(
        ((subtopicRows ?? []) as { id: string; name: string; topic_id: string }[]).map((row) => ({
          id: row.id,
          name: row.name,
          topicId: row.topic_id,
        }))
      );
      setIsLoadingSpec(false);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [activeSubject]);

  const subtopicsByTopic = useMemo(() => {
    const grouped = new Map<string, Subtopic[]>();
    for (const subtopic of subtopics) {
      grouped.set(subtopic.topicId, [...(grouped.get(subtopic.topicId) ?? []), subtopic]);
    }
    return grouped;
  }, [subtopics]);

  // One entry per topic, in specification order, each subtopic carrying the one
  // state its node is drawn in.
  const path = useMemo(
    () =>
      topics.map((topic) => {
        const leaves = (subtopicsByTopic.get(topic.id) ?? []).map((subtopic) => ({
          ...subtopic,
          state: pathState(mastery.get(subtopic.id)?.band ?? 'unknown', ratings.get(subtopic.id) ?? null),
        }));
        return { topic, leaves, progress: summariseTopic(leaves.map((leaf) => leaf.state)) };
      }),
    [topics, subtopicsByTopic, mastery, ratings]
  );

  const nextIndex = nextTopicIndex(path.map((entry) => entry.progress.status));
  const nextEntry = nextIndex >= 0 ? path[nextIndex] : null;
  const open = useMemo(
    () => expanded ?? new Set(nextEntry ? [nextEntry.topic.id] : []),
    [expanded, nextEntry]
  );

  const totals = useMemo(() => {
    const counts: Record<PathState, number> = { strong: 0, shaky: 0, weak: 0, untouched: 0 };
    for (const entry of path) for (const leaf of entry.leaves) counts[leaf.state] += 1;
    return counts;
  }, [path]);
  const ratedCount = useMemo(
    () => subtopics.filter((subtopic) => ratings.has(subtopic.id)).length,
    [subtopics, ratings]
  );

  const toggleTopic = (topicId: string) => {
    setExpanded(() => {
      const next = new Set(open);
      if (next.has(topicId)) next.delete(topicId);
      else next.add(topicId);
      return next;
    });
  };

  const setRating = (subtopicId: string, rating: SelfRating | null) =>
    setRatings((current) => {
      const next = new Map(current);
      if (rating) next.set(subtopicId, rating);
      else next.delete(subtopicId);
      return next;
    });

  const setSavingFlag = (subtopicId: string, on: boolean) =>
    setSaving((current) => {
      const next = new Set(current);
      if (on) next.add(subtopicId);
      else next.delete(subtopicId);
      return next;
    });

  // Clicking the rating that is already selected voids it (DELETE); any other
  // click sets it (POST).
  const rate = useCallback(
    async (subtopicId: string, rating: SelfRating) => {
      const previous = ratings.get(subtopicId) ?? null;
      const clearing = previous === rating;
      // Rating can move the topic the student is up to; pin what is open so the
      // topic they are rating in does not fold away under them.
      setExpanded((current) => current ?? new Set(open));
      // Optimistic: the rating is the student's own claim, so showing it before
      // the round trip cannot be wrong in a way the server would contradict.
      setRating(subtopicId, clearing ? null : rating);
      setSavingFlag(subtopicId, true);

      try {
        const response = await fetch('/api/mastery/self-rating', {
          method: clearing ? 'DELETE' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(clearing ? { subtopicId } : { subtopicId, rating }),
        });

        if (!response.ok) {
          const body = await response.json().catch(() => ({}));
          setRating(subtopicId, previous);
          showToast('error', body.error || (clearing ? 'Could not clear your rating.' : 'Could not save your rating.'));
        }
      } catch {
        setRating(subtopicId, previous);
        showToast('error', 'Network error while saving your rating.');
      } finally {
        setSavingFlag(subtopicId, false);
      }
    },
    [ratings, showToast, open]
  );


  const hasSpec = !isLoading && subjects.length > 0 && !isLoadingSpec && topics.length > 0;
  const totalSubtopics = subtopics.length;
  const attention = nextEntry ? needsAttention(nextEntry.leaves, 3) : [];

  const reportColumn = (
    <>
      <PanelHeading icon={Radar}>Path report</PanelHeading>
      {hasSpec ? (
        <>
          <Panel>
            <div className="flex items-baseline justify-between gap-2">
              <MonoLabel>Strong</MonoLabel>
              <span className="font-mono text-xs text-content-subtle">
                {totals.strong} / {totalSubtopics}
              </span>
            </div>
            <Meter
              fraction={totalSubtopics ? totals.strong / totalSubtopics : 0}
              tone="success"
              className="mt-3"
              label="Subtopics strong"
            />
            <p className="mt-2 text-[13px] text-content-subtle">
              {ratedCount} of {totalSubtopics} rated by you.
            </p>
          </Panel>
          <div className="grid grid-cols-2 gap-2">
            {(['strong', 'shaky', 'weak', 'untouched'] as PathState[]).map((state) => (
              <Stat key={state} label={STATE_LABEL[state]} value={totals[state]} tone={STATE_TONE[state]} />
            ))}
          </div>
          <Panel>
            <MonoLabel>You are here</MonoLabel>
            {nextEntry ? (
              <>
                <p className="mt-2 text-sm font-semibold text-content">{nextEntry.topic.name}</p>
                <p className="mt-0.5 text-[13px] text-content-subtle">
                  Topic {nextIndex + 1} of {path.length}. Start with:
                </p>
                <ul className="mt-2 space-y-1.5">
                  {attention.map((leaf) => (
                    <li key={leaf.id} className="flex items-start gap-2 text-[13px] text-content">
                      <span className={`mt-1.5 size-2.5 shrink-0 rounded-full border-2 ${STATE_DOT[leaf.state]}`} aria-hidden />
                      <span>
                        {leaf.name} <span className="text-content-subtle">· {STATE_LABEL[leaf.state]}</span>
                      </span>
                    </li>
                  ))}
                </ul>
                <Link
                  href="/dashboard/ai-questions"
                  className={buttonStyles({ variant: 'secondary', size: 'sm', className: 'mt-3 w-full justify-center' })}
                >
                  Practise now
                </Link>
              </>
            ) : (
              <p className="mt-2 text-[13px] text-content-subtle">
                Every subtopic is strong. Keep it that way with Daily Review.
              </p>
            )}
          </Panel>
        </>
      ) : null}
      <Panel>
        <p className="text-sm font-semibold text-content">Reading the tree</p>
        <ul className="mt-2 space-y-1.5 text-[13px] text-content-subtle">
          {(['strong', 'shaky', 'weak', 'untouched'] as PathState[]).map((state) => (
            <li key={state} className="flex items-center gap-2">
              <span className={`size-2.5 shrink-0 rounded-full border-2 ${STATE_DOT[state]}`} aria-hidden />
              <span>
                <span className="font-semibold text-content">{STATE_LABEL[state]}</span>
                {state === 'untouched' ? ': nothing measured or rated yet' : null}
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[13px] text-content-subtle">
          What the app measured wins; your own rating colours a subtopic only until it has measured it.
        </p>
      </Panel>
      <Panel>
        <p className="text-sm font-semibold text-content">How ratings are used</p>
        <ul className="mt-2 space-y-1.5 text-[13px] text-content-subtle">
          {SELF_RATINGS.map((rating) => (
            <li key={rating}>
              <span className="font-semibold text-content">{RATING_LABEL[rating]}</span>: {RATING_HINT[rating]}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[13px] text-content-subtle">Your reds go to the front of the review queue.</p>
        <Link
          href="/dashboard/daily-review"
          className={buttonStyles({ variant: 'secondary', size: 'sm', className: 'mt-3 w-full justify-center' })}
        >
          <ListChecks className="h-4 w-4" />
          Daily Review
        </Link>
      </Panel>
    </>
  );

  return (
    <Workspace>
      <PageHeader
        className="border-b border-subtle"
        icon={GitBranch}
        eyebrow="Workspace / Topic Browser"
        title="Topic Browser"
        description="Your path through the specification, topic by topic. Rate each subtopic red, amber or green; your reds go to the front of the review queue."
        actions={
          <>
            <Chip>● Mode: learning path</Chip>
            {activeSubject ? <Chip tone="success">{activeSubject.label}</Chip> : null}
          </>
        }
      />

      <WorkspaceBody aside={reportColumn}>
        {isLoading ? (
          <p className="p-5 text-body text-content-subtle">Loading your specification…</p>
        ) : subjects.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={GraduationCap}
              title="No subjects yet"
              description="Add a subject and we'll pull in its specification so you can see your path through it."
              action={
                <Link href="/dashboard/subjects" className={buttonStyles({ variant: 'primary' })}>
                  Add subjects
                </Link>
              }
            />
          </div>
        ) : (
          <>
            {subjects.length > 1 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-subtle p-5">
                <MonoLabel className="mr-1">Subject</MonoLabel>
                {subjects.map((subject) => (
                  <button
                    key={subject.id}
                    type="button"
                    onClick={() => setActiveSubjectId(subject.id)}
                    aria-pressed={subject.id === activeSubjectId}
                    className={`rounded-md border px-2.5 py-1 font-mono text-xs font-medium transition ${
                      subject.id === activeSubjectId
                        ? 'border-accent bg-accent-muted text-accent'
                        : 'border-subtle bg-surface text-content-subtle hover:border-strong'
                    }`}
                  >
                    {subject.label}
                  </button>
                ))}
              </div>
            )}

            {isLoadingSpec ? (
              <p className="p-5 text-body text-content-subtle">Loading topics…</p>
            ) : topics.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon={GraduationCap}
                  title="No topics for this specification"
                  description="This specification has no seeded topics yet, so there is no path to draw."
                />
              </div>
            ) : (
              <>
                <StatusBar>
                  <span>
                    <span className="font-semibold text-content">{totalSubtopics - totals.untouched}</span> of{' '}
                    <span className="font-semibold text-content">{totalSubtopics}</span> subtopics started
                  </span>
                  <span>{topics.length} topics</span>
                  <span className="ml-auto flex gap-2">
                    <button
                      type="button"
                      onClick={() => setExpanded(new Set(topics.map((topic) => topic.id)))}
                      className={buttonStyles({ variant: 'secondary', size: 'sm' })}
                    >
                      Expand all
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpanded(new Set())}
                      className={buttonStyles({ variant: 'secondary', size: 'sm' })}
                    >
                      Collapse all
                    </button>
                  </span>
                </StatusBar>

                <section className="flex-1 p-5" aria-label="Learning path">
                  <div className="flex items-center gap-3 rounded-lg border border-strong bg-surface-sunken px-4 py-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-accent-fg">
                      <GraduationCap className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <MonoLabel>Your path</MonoLabel>
                      <p className="truncate font-semibold text-content">{activeSubject?.label}</p>
                    </div>
                    <span className="shrink-0 font-mono text-xs text-content-subtle">
                      {totals.strong}/{totalSubtopics} strong
                    </span>
                  </div>

                  <ol className="ml-8">
                    {path.map((entry, index) => (
                      <TopicBranch
                        key={entry.topic.id}
                        name={entry.topic.name}
                        leaves={entry.leaves}
                        progress={entry.progress}
                        isLast={index === path.length - 1}
                        reached={index === 0 || path[index - 1].progress.status === 'complete'}
                        isNext={index === nextIndex}
                        isOpen={open.has(entry.topic.id)}
                        onToggle={() => toggleTopic(entry.topic.id)}
                        mastery={mastery}
                        ratings={ratings}
                        saving={saving}
                        onRate={(subtopicId, rating) => void rate(subtopicId, rating)}
                      />
                    ))}
                  </ol>
                </section>
              </>
            )}
          </>
        )}
      </WorkspaceBody>
    </Workspace>
  );
}

type Leaf = Subtopic & { state: PathState };

/** The trunk is green once the student has been all the way along it. */
const trunk = (done: boolean) => (done ? 'bg-success' : 'bg-strong/40');

/**
 * One topic on the trunk: a node on the line, an elbow out to a card, and when
 * the card is open its subtopics as a smaller branch of their own. The trunk is
 * drawn in two halves per topic, above and below its node, so it turns green
 * exactly as far as the student has got.
 */
function TopicBranch({
  name,
  leaves,
  progress,
  isLast,
  reached,
  isNext,
  isOpen,
  onToggle,
  mastery,
  ratings,
  saving,
  onRate,
}: {
  name: string;
  leaves: Leaf[];
  progress: TopicProgress;
  isLast: boolean;
  /** Everything before this topic is complete, so the line into it is green. */
  reached: boolean;
  isNext: boolean;
  isOpen: boolean;
  onToggle: () => void;
  mastery: Map<string, SubtopicMastery>;
  ratings: Map<string, SelfRating>;
  saving: Set<string>;
  onRate: (subtopicId: string, rating: SelfRating) => void;
}) {
  const complete = progress.status === 'complete';

  return (
    <li className="relative pl-9 pt-3">
      <span aria-hidden className={`absolute left-0 top-0 h-9 w-0.5 -translate-x-1/2 ${trunk(reached)}`} />
      {!isLast && <span aria-hidden className={`absolute bottom-0 left-0 top-9 w-0.5 -translate-x-1/2 ${trunk(complete)}`} />}
      <span aria-hidden className={`absolute left-0 top-9 h-0.5 w-9 -translate-y-1/2 ${trunk(complete)}`} />
      <span
        aria-hidden
        className={`absolute left-0 top-9 grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 ${
          complete
            ? 'border-success bg-success text-surface'
            : progress.status === 'started'
              ? 'border-accent bg-surface'
              : 'border-strong bg-surface'
        } ${isNext ? 'ring-4 ring-accent-ring' : ''}`}
      >
        {complete ? (
          <Check className="size-3.5" strokeWidth={3} />
        ) : progress.status === 'started' ? (
          <span className="size-2 rounded-full bg-accent" />
        ) : null}
      </span>

      <div className={`rounded-lg border bg-surface ${isNext ? 'border-accent' : 'border-subtle'}`}>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isOpen}
          className="flex w-full items-start gap-3 px-4 py-3 text-left"
        >
          {isOpen ? (
            <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-content-subtle" />
          ) : (
            <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-content-subtle" />
          )}
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold text-content">{name}</span>
              {isNext && <Chip tone="success">You are here</Chip>}
            </span>
            {leaves.length > 0 && (
              <span
                role="img"
                aria-label={`${progress.counts.strong} strong, ${progress.counts.shaky} shaky, ${progress.counts.weak} weak, ${progress.counts.untouched} not started`}
                className="mt-2 flex h-1.5 gap-px overflow-hidden rounded-full"
              >
                {leaves.map((leaf) => (
                  <span key={leaf.id} className={`flex-1 ${STATE_SEGMENT[leaf.state]}`} />
                ))}
              </span>
            )}
          </span>
          <span className="shrink-0 font-mono text-xs text-content-subtle">
            {progress.counts.strong}/{progress.total}
          </span>
        </button>

        {isOpen && (
          <ol className="border-t border-subtle px-4 py-2">
            {leaves.map((leaf, index) => (
              <LeafNode
                key={leaf.id}
                leaf={leaf}
                isLast={index === leaves.length - 1}
                measured={mastery.get(leaf.id)}
                selected={ratings.get(leaf.id) ?? null}
                saving={saving.has(leaf.id)}
                onRate={onRate}
              />
            ))}
          </ol>
        )}
      </div>
    </li>
  );
}

function LeafNode({
  leaf,
  isLast,
  measured,
  selected,
  saving,
  onRate,
}: {
  leaf: Leaf;
  isLast: boolean;
  measured: SubtopicMastery | undefined;
  selected: SelfRating | null;
  saving: boolean;
  onRate: (subtopicId: string, rating: SelfRating) => void;
}) {
  const band = measured?.band ?? 'unknown';

  return (
    <li className="relative py-2 pl-7">
      <span aria-hidden className={`absolute left-1.5 top-0 w-px bg-strong/40 ${isLast ? 'h-5' : 'h-full'}`} />
      <span aria-hidden className="absolute left-1.5 top-5 h-px w-4 bg-strong/40" />
      <span
        aria-hidden
        className={`absolute left-1.5 top-5 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 ${STATE_DOT[leaf.state]}`}
      />

      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1 basis-48">
          <p className="text-body text-content">{leaf.name}</p>
          <span
            className={`mt-1 inline-flex rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold ${masteryBadgeTone(band)}`}
          >
            {MASTERY_LABEL[band]}
          </span>
        </div>

        <div role="group" aria-label={`Confidence for ${leaf.name}`} className="flex shrink-0 gap-1.5">
          {SELF_RATINGS.map((rating) => (
            <button
              key={rating}
              type="button"
              disabled={saving}
              onClick={() => onRate(leaf.id, rating)}
              aria-pressed={selected === rating}
              title={selected === rating ? 'Click again to clear' : selected ? `Change to ${RATING_LABEL[rating]}: ${RATING_HINT[rating]}` : RATING_HINT[rating]}
              className={`rounded-md border px-3 py-1.5 font-mono text-xs font-semibold transition disabled:opacity-60 ${ratingTone(rating, selected === rating)}`}
            >
              {RATING_LABEL[rating]}
            </button>
          ))}
        </div>
      </div>
    </li>
  );
}
