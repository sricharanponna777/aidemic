'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { CalendarDays, CheckCircle2, Circle, Radar, Sparkles, Trash2, Wand2 } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { createClient } from '@/lib/supabase-client';
import { buttonStyles } from '@/components/ui/button';
import { fieldStyles } from '@/components/ui/field';
import { PageHeader, EmptyState } from '@/components/ui/feedback';
import { Chip, Meter, MonoLabel, Panel, PageLinks, PanelHeading, StatusBar, Workspace, WorkspaceBody } from '@/components/ui/telemetry';
import { getPaperCount, getSavedSpecName, getSubjectLabel } from '@/lib/ai/subjectConfig';
import { nextPaperDate, paperNumbers, SESSION_LABELS, type SubjectPaper, type SubjectPaperRow } from '@/lib/examPapers';
import { mapStudentSubjectRow, STUDENT_SUBJECT_SELECT, type StudentSubjectRow } from '@/lib/ai/studentSubjects';
import { buildRevisionPlan, daysUntilExam, type PlannerSubject } from '@/lib/revisionPlanner';
import { readDueSubtopics } from '@/lib/mastery/read';
import type { Summary } from '@/lib/mocks/model';
import { coursePapers, EXAM_DATES, EXAM_SERIES, timetabledPapers } from '@/lib/mocks/examDates';
import { useToast } from '@/components/ToastProvider';
import { PlanCalendar, type CalendarEvent } from './PlanCalendar';

type SubjectRow = StudentSubjectRow & {
  target_grade: string | null;
  current_grade: string | null;
  exam_series: string | null;
};

type PlanRow = {
  id: string;
  title: string;
  planned_date: string;
  estimated_minutes: number | null;
  status: string | null;
  subtopic_id: string | null;
};

type SubjectInfo = {
  id: string;
  label: string;
  /** The course's name in the exam-date table, '' when it is not known. */
  specName: string;
  /** The next paper still to sit; the plan schedules toward it. */
  examDate: string | null;
  papers: SubjectPaper[];
  paperCount: number;
  targetGrade: string | null;
  predictedGrade: string | null;
  weakTopics: string[];
  /** Set only for subjects the Learning Spine has measured. */
  weakTopicRetrievability?: number[];
  weakTopicSubtopicIds?: (string | null)[];
};

/** Weak topics per subject to carry into one plan. */
const MAX_WEAK_TOPICS = 6;

/** The countdown picker's value for a course from the full timetable is this and its name. */
const COURSE = 'course:';

const PLAN_TERM_NAME = 'AIDemic Revision Plan';

export default function PlannerPage() {
  const { session } = useAuth();
  const { showToast } = useToast();
  const userId = session?.user?.id;

  const [subjects, setSubjects] = useState<SubjectInfo[]>([]);
  const [items, setItems] = useState<PlanRow[]>([]);
  const [mocks, setMocks] = useState<Summary[]>([]);
  /** Whose days left the side cards show: '' for all the student's own, a subject id, or COURSE + name. */
  const [countdownFor, setCountdownFor] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);

  const load = useCallback(async () => {
    if (!userId) return;
    setIsLoading(true);
    const supabase = createClient();

    const [{ data: subjectRows }, { data: paperRows }, { data: attemptRows }, { data: termRows }, dueSubtopics, mockRows] = await Promise.all([
      supabase
        .from('student_subjects')
        .select(`id, target_grade, current_grade, exam_series, ${STUDENT_SUBJECT_SELECT}`)
        .eq('user_id', userId)
        .order('created_at', { ascending: true }),
      supabase
        .from('student_subject_papers')
        .select('student_subject_id, paper_number, exam_date, session')
        .eq('user_id', userId),
      supabase
        .from('exam_practice_attempts')
        .select('subject, weakness_tags, weakness_analysis')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .limit(60),
      supabase.from('academic_terms').select('id').eq('user_id', userId).eq('name', PLAN_TERM_NAME).maybeSingle(),
      // Already ordered overdue-first then weakest-first, which is the order the
      // planner wants to cycle sessions through.
      readDueSubtopics(supabase, userId),
      // timed_mocks is service role only, so mocks come through their route. A failure only
      // leaves them off the countdown.
      fetch('/api/mocks')
        .then((r) => (r.ok ? (r.json() as Promise<Summary[]>) : []))
        .catch(() => []),
    ]);
    setMocks(Array.isArray(mockRows) ? mockRows : []);

    // Weak topics grouped by raw subject key.
    const weakBySubject = new Map<string, Set<string>>();
    for (const a of (attemptRows ?? []) as { subject: string; weakness_tags: string[] | null; weakness_analysis: string[] | null }[]) {
      const tags = (a.weakness_tags?.length ? a.weakness_tags : a.weakness_analysis) ?? [];
      const set = weakBySubject.get(a.subject) ?? new Set<string>();
      for (const t of tags) {
        const clean = t.replace(/^Main pattern to fix:\s*/i, '').trim();
        if (clean) set.add(clean);
      }
      weakBySubject.set(a.subject, set);
    }

    // Spine-measured subtopics, keyed by the same lowercase subject name
    // mapStudentSubjectRow produces, so the two paths are interchangeable below.
    const spineBySubject = new Map<string, typeof dueSubtopics>();
    for (const row of dueSubtopics) {
      spineBySubject.set(row.scope.subject, [...(spineBySubject.get(row.scope.subject) ?? []), row]);
    }

    const papersBySubject = new Map<string, SubjectPaper[]>();
    for (const row of (paperRows ?? []) as SubjectPaperRow[]) {
      papersBySubject.set(row.student_subject_id, [
        ...(papersBySubject.get(row.student_subject_id) ?? []),
        { paperNumber: row.paper_number, examDate: row.exam_date, session: row.session },
      ]);
    }

    const infos: SubjectInfo[] = ((subjectRows ?? []) as unknown as SubjectRow[]).map((row) => {
      const mapped = mapStudentSubjectRow(row);
      const spine = (spineBySubject.get(mapped.subject) ?? []).slice(0, MAX_WEAK_TOPICS);
      // A subject sat in the exam-date table's series counts down to its real papers. A paper
      // the timetable gives no date (a language's Speaking, set by the school) keeps the student's.
      const specName = getSavedSpecName(mapped);
      const own = papersBySubject.get(row.id) ?? [];
      const timetabled = timetabledPapers(specName, row.exam_series);
      const papers = timetabled
        ? [...timetabled, ...own.filter((p) => !timetabled.some((t) => t.paperNumber === p.paperNumber))].sort(
            (a, b) => a.paperNumber - b.paperNumber
          )
        : own;

      // The spine gives real curriculum subtopics with a measured retrievability;
      // weakness_tags gives LLM-authored strings and no measurement. Prefer the
      // former per subject, and keep the latter for subjects it has not reached
      // yet -- a student mid-migration should not lose their timetable.
      const base = {
        id: row.id,
        label: getSubjectLabel(mapped.subject),
        specName,
        examDate: nextPaperDate(papers),
        papers,
        paperCount: paperNumbers(getPaperCount(mapped), papers).length,
        targetGrade: row.target_grade,
        predictedGrade: row.current_grade,
      };

      if (spine.length > 0) {
        return {
          ...base,
          weakTopics: spine.map((item) => item.subtopicName),
          weakTopicRetrievability: spine.map((item) => item.retrievability),
          weakTopicSubtopicIds: spine.map((item) => item.subtopicId),
        };
      }

      return {
        ...base,
        weakTopics: [...(weakBySubject.get(mapped.subject) ?? new Set())].slice(0, MAX_WEAK_TOPICS),
      };
    });
    setSubjects(infos);

    const termId = (termRows as { id: string } | null)?.id ?? null;
    if (termId) {
      const { data: planRows } = await supabase
        .from('study_plan_items')
        .select('id, title, planned_date, estimated_minutes, status, subtopic_id')
        .eq('term_id', termId)
        .gte('planned_date', new Date().toISOString().slice(0, 10))
        .order('planned_date', { ascending: true });
      setItems((planRows ?? []) as PlanRow[]);
    } else {
      setItems([]);
    }
    setIsLoading(false);
  }, [userId]);

  useEffect(() => {
    // Defer so the synchronous setState inside load() doesn't run directly in
    // the effect body (matches the pattern used across the dashboard pages).
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  // One countdown per paper, soonest first; a morning paper sorts before an
  // afternoon one on the same day.
  const upcomingExams = useMemo(
    () =>
      subjects
        .flatMap((s) =>
          s.papers.map((paper) => ({
            key: `${s.id}:${paper.paperNumber}`,
            subjectId: s.id,
            label: s.paperCount > 1 ? `${s.label} · Paper ${paper.paperNumber}` : s.label,
            examDate: paper.examDate,
            session: paper.session,
            targetGrade: s.targetGrade,
            predictedGrade: s.predictedGrade,
            days: daysUntilExam(paper.examDate),
          }))
        )
        .filter((exam): exam is typeof exam & { days: number; examDate: string } => exam.days !== null && exam.days >= 0)
        .sort((a, b) => a.days - b.days || (a.session === 'afternoon' ? 1 : 0) - (b.session === 'afternoon' ? 1 : 0)),
    [subjects]
  );

  // Each dated mock paper counts down beside the real papers. They only count down: the
  // plan itself still schedules toward the real exams.
  const countdowns = useMemo(
    () =>
      [
        ...upcomingExams,
        ...mocks.flatMap((m) =>
          m.schedule.flatMap((s, i) => {
            const days = daysUntilExam(s.date);
            if (days === null || days < 0) return [];
            const label = `${m.title} · ${s.paper}`;
            return [{ key: `mock:${m.id}:${i}`, mockId: m.id, subjectId: m.student_subject_id, label, examDate: s.date, session: null, days }];
          })
        ),
      ].sort((a, b) => a.days - b.days),
    [upcomingExams, mocks]
  );

  // The rest of the timetable: every course the student has no dates of their own for.
  const otherExams = useMemo(() => {
    const dated = new Set(subjects.filter((s) => s.papers.some((p) => p.examDate)).map((s) => s.specName));
    return Object.keys(EXAM_DATES)
      .filter((course) => !dated.has(course))
      .sort()
      .flatMap((course) =>
        coursePapers(course).flatMap((paper) => {
          const days = daysUntilExam(paper.examDate);
          if (days === null || days < 0) return [];
          const label = `${course} · Paper ${paper.paperNumber}`;
          return [{ key: `${course}:${paper.paperNumber}`, course, label, examDate: paper.examDate, session: paper.session, days }];
        })
      )
      .sort((a, b) => a.days - b.days);
  }, [subjects]);

  const shownCountdowns = countdownFor.startsWith(COURSE)
    ? otherExams.filter((exam) => COURSE + exam.course === countdownFor)
    : countdowns.filter((exam) => !countdownFor || exam.subjectId === countdownFor);

  const handleGenerate = async () => {
    if (!userId) return;
    setIsGenerating(true);
    const supabase = createClient();

    const plannerSubjects: PlannerSubject[] = subjects.map((s) => ({
      id: s.id,
      label: s.label,
      examDate: s.examDate,
      weakTopics: s.weakTopics,
      weakTopicRetrievability: s.weakTopicRetrievability,
      weakTopicSubtopicIds: s.weakTopicSubtopicIds,
    }));
    const plan = buildRevisionPlan(plannerSubjects);

    if (plan.length === 0) {
      showToast('error', 'Add a paper date to at least one subject first.');
      setIsGenerating(false);
      return;
    }

    // Get or create the plan's academic term (owns items via RLS).
    let termId: string;
    const { data: existingTerm } = await supabase
      .from('academic_terms')
      .select('id')
      .eq('user_id', userId)
      .eq('name', PLAN_TERM_NAME)
      .maybeSingle();

    if (existingTerm) {
      termId = (existingTerm as { id: string }).id;
      // Clear future items so regeneration replaces rather than duplicates. If the delete
      // fails, stop: inserting the new plan on top of the old one left both on the timetable.
      // "Today" is the student's calendar date, as the planner's own dates are.
      const { error: clearError } = await supabase
        .from('study_plan_items')
        .delete()
        .eq('term_id', termId)
        .gte('planned_date', new Date().toLocaleDateString('en-CA'));
      if (clearError) {
        showToast('error', 'Could not replace your plan. Please try again.');
        setIsGenerating(false);
        return;
      }
    } else {
      const lastDate = plan[plan.length - 1].plannedDate;
      const { data: newTerm, error: termError } = await supabase
        .from('academic_terms')
        .insert({
          user_id: userId,
          name: PLAN_TERM_NAME,
          start_date: new Date().toLocaleDateString('en-CA'),
          end_date: lastDate,
          description: 'Auto-generated revision timetable',
        })
        .select('id')
        .single();
      if (termError || !newTerm) {
        showToast('error', 'Could not create your plan. Please try again.');
        setIsGenerating(false);
        return;
      }
      termId = (newTerm as { id: string }).id;
    }

    const { error: insertError } = await supabase.from('study_plan_items').insert(
      plan.map((item) => ({
        term_id: termId,
        title: item.title,
        planned_date: item.plannedDate,
        estimated_minutes: item.estimatedMinutes,
        status: 'planned',
        subtopic_id: item.subtopicId ?? null,
      }))
    );

    if (insertError) {
      showToast('error', 'Could not save your plan. Please try again.');
    } else {
      showToast('success', `Generated ${plan.length} revision sessions.`);
      await load();
    }
    setIsGenerating(false);
  };

  // Both update optimistically; a failed write is put back rather than left looking saved.
  const toggleItem = async (item: PlanRow) => {
    const nextStatus = item.status === 'done' ? 'planned' : 'done';
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, status: nextStatus } : i)));
    const supabase = createClient();
    const { error } = await supabase.from('study_plan_items').update({ status: nextStatus }).eq('id', item.id);
    if (error) {
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, status: item.status } : i)));
      showToast('error', 'Could not update that session. Please try again.');
    }
  };

  const deleteItem = async (id: string) => {
    const removed = items.find((i) => i.id === id);
    setItems((prev) => prev.filter((i) => i.id !== id));
    const supabase = createClient();
    const { error } = await supabase.from('study_plan_items').delete().eq('id', id);
    if (error) {
      if (removed) setItems((prev) => [...prev, removed]);
      showToast('error', 'Could not remove that session. Please try again.');
    }
  };

  const calendarEvents = useMemo<CalendarEvent[]>(
    () =>
      [...countdowns, ...otherExams].map((exam) => ({
        key: exam.key,
        date: exam.examDate,
        label: exam.label,
        detail: exam.session ? SESSION_LABELS[exam.session] : null,
        mockHref: 'mockId' in exam ? `/dashboard/mocks?mock=${exam.mockId}` : null,
        other: 'course' in exam,
      })),
    [countdowns, otherExams]
  );

  const doneCount = items.filter((i) => i.status === 'done').length;

  const generateButton = (
    <button
      type="button"
      onClick={handleGenerate}
      disabled={isGenerating || subjects.length === 0}
      className={buttonStyles({ variant: 'primary', className: 'max-sm:w-full' })}
    >
      <Wand2 className="h-4 w-4" />
      {isGenerating ? 'Generating…' : items.length > 0 ? 'Regenerate plan' : 'Generate plan'}
    </button>
  );

  const calendar = (
    <PlanCalendar events={calendarEvents} sessions={items}>
      {(item) => (
        <li key={item.id} className="flex items-center gap-3 px-4 py-3">
          <button
            type="button"
            onClick={() => toggleItem(item)}
            aria-pressed={item.status === 'done'}
            aria-label={item.status === 'done' ? 'Mark as not done' : 'Mark as done'}
            className="shrink-0 text-success"
          >
            {item.status === 'done' ? (
              <CheckCircle2 className="h-5 w-5" />
            ) : (
              <Circle className="h-5 w-5 text-content-subtle" />
            )}
          </button>
          <div className="min-w-0 flex-1">
            <p className={`text-body ${item.status === 'done' ? 'text-content-subtle line-through' : 'text-content'}`}>
              {item.title}
            </p>
            <p className="font-mono text-xs text-content-subtle">
              {item.estimated_minutes ?? 30} min
              {item.subtopic_id ? (
                <>
                  {' · '}
                  <Link
                    href={`/dashboard/daily-review?subtopic=${item.subtopic_id}`}
                    className="font-semibold text-accent hover:underline"
                  >
                    Practise now
                  </Link>
                </>
              ) : null}
            </p>
          </div>
          <button
            type="button"
            onClick={() => deleteItem(item.id)}
            className="shrink-0 text-content-subtle transition hover:text-danger"
            aria-label="Remove session"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </li>
      )}
    </PlanCalendar>
  );

  const reportColumn = (
    <>
      <PanelHeading icon={Radar}>Exam countdown</PanelHeading>
      {items.length > 0 ? (
        <Panel>
          <div className="flex items-baseline justify-between gap-2">
            <MonoLabel>Sessions done</MonoLabel>
            <span className="font-mono text-xs text-content-subtle">
              {doneCount} / {items.length}
            </span>
          </div>
          <Meter fraction={items.length ? doneCount / items.length : 0} className="mt-3" label="Sessions done" />
        </Panel>
      ) : null}
      <Panel>
        <label htmlFor="countdown-subject">
          <MonoLabel>Show days left for</MonoLabel>
        </label>
        <select
          id="countdown-subject"
          value={countdownFor}
          onChange={(e) => setCountdownFor(e.target.value)}
          className={fieldStyles('mt-2')}
        >
          <option value="">All my subjects</option>
          {subjects.length > 0 && (
            <optgroup label="My subjects">
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.specName || s.label}
                </option>
              ))}
            </optgroup>
          )}
          {otherExams.length > 0 && (
            <optgroup label={`Exam timetable, ${EXAM_SERIES}`}>
              {[...new Set(otherExams.map((exam) => exam.course))].sort().map((course) => (
                <option key={course} value={COURSE + course}>
                  {course}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </Panel>
      {shownCountdowns.map((exam) => (
        <Panel key={exam.key}>
          {'mockId' in exam ? (
            <>
              <Link
                href={`/dashboard/mocks?mock=${exam.mockId}`}
                className="block min-w-0 truncate text-sm font-semibold text-content hover:text-accent"
              >
                {exam.label}
              </Link>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                <Chip>Mock</Chip>
              </div>
            </>
          ) : (
            <>
              <p className="min-w-0 truncate text-sm font-semibold text-content">{exam.label}</p>
              {'predictedGrade' in exam && (exam.predictedGrade || exam.targetGrade) ? (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {exam.predictedGrade && <Chip>Predicted {exam.predictedGrade}</Chip>}
                  {exam.targetGrade && <Chip tone="success">Target {exam.targetGrade}</Chip>}
                </div>
              ) : null}
            </>
          )}
          <p className={`mt-2 font-mono text-2xl font-semibold ${exam.days <= 14 ? 'text-danger' : 'text-content'}`}>
            {exam.days === 0 ? 'Today' : `${exam.days} ${exam.days === 1 ? 'day' : 'days'}`}
          </p>
          <p className="font-mono text-[11px] text-content-subtle">
            {new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'long' }).format(
              new Date(`${exam.examDate}T00:00:00`)
            )}
            {exam.session ? ` · ${SESSION_LABELS[exam.session]}` : ''}
          </p>
        </Panel>
      ))}
      {!shownCountdowns.some((exam) => !('mockId' in exam)) && (
        <Panel>
          <p className="text-sm font-semibold text-content">No exam dates yet</p>
          <p className="mt-1 text-[13px] text-content-subtle">
            Add exam dates on the{' '}
            <Link href="/dashboard/subjects" className="font-semibold text-accent hover:underline">
              Subjects
            </Link>{' '}
            page and they count down here.
          </p>
        </Panel>
      )}
    </>
  );

  return (
    <Workspace>
      <PageHeader
        className="border-b border-subtle"
        icon={CalendarDays}
        eyebrow="Review / Timetable"
        title="Revision Planner"
        description="A timetable weighted toward your weakest topics and nearest exams."
        actions={
          <>
            <Chip>● Mode: weak topics first</Chip>
            {upcomingExams[0] ? (
              <Chip tone="danger">
                <CalendarDays className="h-3 w-3" /> Next exam: {upcomingExams[0].days === 0 ? 'today' : `${upcomingExams[0].days}d`}
              </Chip>
            ) : null}
          </>
        }
      />

      <WorkspaceBody aside={reportColumn}>
        <PageLinks page="/dashboard/planner" />
        {isLoading ? (
          <p className="p-5 text-body text-content-subtle">Loading your plan…</p>
        ) : subjects.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={Sparkles}
              title="No subjects yet"
              description="Add your subjects and exam dates, then generate a revision timetable."
              action={
                <Link href="/dashboard/subjects" className={buttonStyles({ variant: 'primary' })}>
                  Add subjects
                </Link>
              }
            />
          </div>
        ) : items.length === 0 ? (
          <>
            <p className="border-b border-subtle px-5 py-3 text-[13px] text-content-muted">
              {upcomingExams.length === 0 ? (
                <>
                  <Link href="/dashboard/subjects" className="font-semibold text-accent hover:underline">
                    Set your exam dates
                  </Link>{' '}
                  to generate a plan that counts down to each paper.
                </>
              ) : (
                'No plan yet. Generate a timetable to add revision sessions to the calendar, weighted toward your weak topics.'
              )}
            </p>
            {calendar}
            <div className="flex justify-end border-t border-subtle p-4">{generateButton}</div>
          </>
        ) : (
          <>
            <StatusBar>
              <span>
                <span className="font-semibold text-content">{doneCount}</span> of{' '}
                <span className="font-semibold text-content">{items.length}</span> sessions done
              </span>
              <span>{new Set(items.map((i) => i.planned_date)).size} days planned</span>
            </StatusBar>

            {calendar}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-subtle p-4">
              <p className="font-mono text-xs text-content-subtle max-sm:hidden">Regenerating replaces today&apos;s and later sessions</p>
              {generateButton}
            </div>
          </>
        )}
      </WorkspaceBody>
    </Workspace>
  );
}
