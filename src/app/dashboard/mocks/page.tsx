'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  Clock,
  FileText,
  Plus,
  Radar,
  Timer,
  Trash2,
} from 'lucide-react';
import { useUserSubjects } from '@/hooks/useUserSubjects';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/feedback';
import { fieldStyles } from '@/components/ui/field';
import { Workspace, WorkspaceBody, PageLinks, PanelHeading, Panel, Chip, MonoLabel } from '@/components/ui/telemetry';
import { getPaperCount, getSubjectLabel, getSavedSpecLabel } from '@/lib/ai/subjectConfig';
import {
  pendingPaper,
  outOfOrder,
  calendarDay,
  dayFormat,
  allocate,
  MAX_MINUTES,
  MIN_MINUTES,
  shortTime,
  fixedMarkScheme,
  MAX_QUESTIONS,
  maxTotalMarks,
  validMarks,
  validMinutes,
  newPaper,
  sittable,
  type Draft,
  type Mock,
  type Paper,
  type Topic,
  type Summary,
} from '@/lib/mocks/model';
import { paperPath } from '@/lib/papers/constants';
import type { FullTemplate } from '@/lib/mocks/full';
import { DurationField } from './DurationField';
import { Syllabus } from './Syllabus';
import { FullMockSetup } from './FullMockSetup';
import { NewMock } from './NewMock';
import { MockPapers } from './MockPapers';
import { PaperTopics } from './PaperTopics';
import { Sitting, Results } from './Sitting';
import { readMock, request, message, send } from './client';

export default function MocksPage() {
  const router = useRouter();
  const { subjects, isLoading, error: subjectError } = useUserSubjects();
  const [view, setView] = useState<'list' | 'new' | 'full' | 'papers' | 'topics' | 'edit' | 'review'>('list');
  const [fullSetup, setFullSetup] = useState<{
    subjectId: string;
    template: FullTemplate;
    title: string;
  } | null>(null);
  const [list, setList] = useState<Summary[] | null>(null);
  const [saved, setSaved] = useState<Mock | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [topics, setTopics] = useState<Topic[]>([]);
  const [active, setActive] = useState('');
  const [busy, setBusy] = useState('Loading mocks…');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const subject = subjects.find((s) => s.id === draft?.student_subject_id);
  const paper = draft?.papers.find((p) => p.id === active);
  const pending = saved && pendingPaper(saved);
  // A paper may be saved with no topics, so Paper 1 can be generated without setting up Paper 2.
  // Its topics are chosen from the paper list once the paper before it is finished.
  const chosen = draft?.papers.filter((p) => p.selected.length > 0) ?? [];
  // Setup is only for a new mock, which exists only in the browser until it is saved.
  const dirty = view === 'edit' && !!draft;

  const finish = useCallback((mock: Mock) => {
    setSaved(mock);
    setDraft(mock);
    setView('review');
    setBusy('');
  }, []);

  const remember = useCallback((mock: Mock) => {
    setSaved(mock);
    setDraft(mock);
    window.history.replaceState(null, '', '?mock=' + mock.id);
  }, []);

  const loadList = useCallback(async () => {
    setBusy('Loading mocks…');
    setList(null);
    setError('');
    try {
      const items = await request<Summary[]>('/api/mocks');
      setList(items);
      setView(items.length ? 'list' : 'new');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  }, []);

  const open = useCallback(
    async (id: string) => {
      setBusy('Opening mock…');
      setNotice('');
      setError('');
      try {
        const mock = await readMock(id);
        remember(mock);
        setView('papers');
        setActive((pendingPaper(mock) ?? mock.papers[0]).id);
      } catch (e) {
        setError(message(e));
      } finally {
        setBusy('');
      }
    },
    [remember]
  );

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('mock');
    const init = setTimeout(() => {
      if (id) void open(id);
      else void loadList();
    }, 0);
    return () => clearTimeout(init);
  }, [loadList, open]);

  async function create(subjectId: string, title: string) {
    const course = subjects.find((s) => s.id === subjectId);
    if (!course) return;
    setBusy('Loading syllabus…');
    setError('');
    setNotice('');
    try {
      const syllabus = await request<Topic[]>('/api/mocks?subject=' + course.id);
      const papers = Array.from({ length: Math.max(1, getPaperCount(course)) }, (_, i) => newPaper(i + 1, course));
      setDraft({ title, student_subject_id: course.id, papers });
      setSaved(null);
      setActive(papers[0].id);
      setTopics(syllabus);
      setView('edit');
      window.history.replaceState(null, '', window.location.pathname);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  }

  async function startFull(subjectId: string, title: string) {
    setBusy('Loading the real papers…');
    setError('');
    setNotice('');
    try {
      const template = await request<FullTemplate>('/api/mocks?full=1&subject=' + subjectId);
      setFullSetup({ subjectId, template, title });
      setView('full');
      window.history.replaceState(null, '', window.location.pathname);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  }

  async function createFull(title: string, choices: Record<string, string[]>, dates: string[]) {
    if (!fullSetup) return;
    setBusy('Creating your full mock…');
    setError('');
    try {
      const mock = await send({
        action: 'create-full',
        student_subject_id: fullSetup.subjectId,
        title,
        choices,
        dates,
      });
      remember(mock);
      setActive(mock.papers[0].id);
      setFullSetup(null);
      setView('papers');
      setNotice('Full mock created. Sit the papers in order, generating each one when you are ready to sit it.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  }

  async function chooseTopics(paperId: string) {
    if (!saved) return;
    setActive(paperId);
    setError('');
    setNotice('');
    setBusy('Loading syllabus…');
    try {
      setTopics(await request<Topic[]>('/api/mocks?subject=' + saved.student_subject_id));
      setView('topics');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  }

  async function saveTopics({ id, minutes, totalMarks, selected }: Paper) {
    if (!saved) return;
    setError('');
    setBusy('Saving…');
    try {
      remember(
        await send({ action: 'topics', id: saved.id, version: saved.version, paperId: id, minutes, totalMarks, selected })
      );
      setView('papers');
      setNotice('Topics saved. Generate the paper when you’re ready to sit it.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  }

  async function perform(action: 'save' | 'generate' | 'start' | 'print', paperId = active) {
    if (!draft || !draft.papers.some((p) => p.id === paperId)) return;
    setActive(paperId);
    setError('');
    setNotice('');
    setBusy(
      action === 'generate'
        ? 'Generating and checking questions…'
        : action === 'start'
          ? 'Starting timer…'
          : action === 'print'
            ? 'Preparing your paper to print…'
            : 'Saving…'
    );
    try {
      let mock = saved;
      if (!mock) {
        mock = await send({
          action: 'save',
          title: draft.title,
          papers: draft.papers,
          student_subject_id: draft.student_subject_id,
        });
        remember(mock);
        // A saved mock cannot be edited, so leave setup now: if generating fails, it is
        // retried from the paper list rather than from a setup that can no longer save.
        setView('papers');
      }
      if (action !== 'save') {
        mock = await send({
          action,
          id: mock.id,
          version: mock.version,
          paperId,
          runId: mock.runs[paperId]?.id,
        });
        remember(mock);
      }
      const sheet = action === 'print' ? mock.runs[paperId]?.printedPaperId : undefined;
      if (sheet) {
        router.push(paperPath(sheet, true));
        return;
      }
      setView('papers');
      setNotice(
        action === 'save' ? 'Mock saved.' : action === 'generate' ? 'Paper ready. Start when you’re ready.' : ''
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  }
  function leave() {
    if (dirty && !window.confirm('Discard your unsaved changes?')) return;
    setDraft(null);
    setSaved(null);
    setView('list');
    void loadList();
    setError('');
    setNotice('');
    window.history.replaceState(null, '', window.location.pathname);
  }
  function replace(papers: Paper[], id: string) {
    setDraft({ ...draft!, papers });
    setActive(id);
    setNotice('');
    setError('');
  }
  function edit(changes: Partial<Paper>) {
    if (!draft) return;
    replace(
      draft.papers.map((p) => (p.id === active ? { ...p, ...changes } : p)),
      active
    );
  }
  if (saved && pending)
    return <Sitting key={saved.runs[pending.id].id} initial={saved} paper={pending} finish={finish} />;
  if (saved && view === 'review' && paper)
    return <Results mock={saved} paper={paper} back={() => setView('papers')} />;

  const problem = error || ((view === 'new' || view === 'edit') && subjectError);
  const feedback = (
    <>
      {problem && (
        <div role="alert" className="border-b border-danger/30 bg-danger-muted p-4 text-sm text-danger">
          {problem}{' '}
          <Button variant="ghost" size="sm" disabled={!!busy} onClick={() => window.location.reload()}>
            Reload
          </Button>
        </div>
      )}
      {(busy || notice) && (
        <p role="status" className="border-b border-subtle bg-surface-sunken px-5 py-3 text-sm">
          {busy || notice}
        </p>
      )}
    </>
  );

  if (view === 'papers' && saved)
    return (
      <Workspace>
        <PageHeader
          title={<span className="break-words">{saved.title}</span>}
          icon={Timer}
          eyebrow="Mocks / Papers"
          description={subject ? getSavedSpecLabel(subject) : undefined}
          className="border-b border-subtle"
          actions={
            <Button variant="secondary" disabled={!!busy} onClick={leave}>
              All mocks
            </Button>
          }
        />
        <PageLinks page="/dashboard/mocks" />
        {feedback}
        <MockPapers
          mock={saved}
          busy={!!busy}
          perform={perform}
          chooseTopics={chooseTopics}
          review={(id) => {
            setActive(id);
            setNotice('');
            setError('');
            setView('review');
          }}
        />
      </Workspace>
    );

  if (view === 'topics' && saved && subject && paper)
    return (
      <Workspace>
        <PageHeader
          title={<span className="break-words">{paper.name}</span>}
          icon={Timer}
          eyebrow="Mocks / Choose topics"
          description={saved.title}
          className="border-b border-subtle"
        />
        <PageLinks page="/dashboard/mocks" />
        {feedback}
        <PaperTopics
          key={paper.id}
          initial={paper}
          papers={saved.papers}
          topics={topics}
          course={subject}
          busy={!!busy}
          save={saveTopics}
          back={() => {
            setError('');
            setView('papers');
          }}
        />
      </Workspace>
    );

  if (view === 'full' && fullSetup) {
    const course = subjects.find((s) => s.id === fullSetup.subjectId);
    return (
      <Workspace>
        <PageHeader
          title={course ? getSubjectLabel(course.subject) + ' full mock' : 'Full mock'}
          icon={Timer}
          eyebrow="Mocks / Full mock"
          description={course ? getSavedSpecLabel(course) : undefined}
          className="border-b border-subtle"
          actions={
            <Button variant="secondary" disabled={!!busy} onClick={leave}>
              All mocks
            </Button>
          }
        />
        <PageLinks page="/dashboard/mocks" />
        {feedback}
        <FullMockSetup
          template={fullSetup.template}
          defaultTitle={fullSetup.title}
          busy={!!busy}
          create={createFull}
        />
      </Workspace>
    );
  }

  if (view === 'list' || view === 'new')
    return (
      <Workspace>
        <PageHeader
          title={view === 'new' ? 'Create new mock' : 'Mocks'}
          icon={Timer}
          eyebrow={view === 'new' ? 'Mocks / New mock' : 'Mocks'}
          description={
            view === 'new'
              ? 'Choose which round of mocks this is, the subject and the day your school sits it.'
              : undefined
          }
          className="border-b border-subtle"
          actions={
            view === 'list' && list ? (
              <Button
                disabled={!!busy}
                onClick={() => {
                  setNotice('');
                  setError('');
                  setView('new');
                }}
              >
                <Plus className="size-4" />
                New mock
              </Button>
            ) : list?.length || (!list && error) ? (
              <Button variant="secondary" disabled={!!busy} onClick={leave}>
                All mocks
              </Button>
            ) : null
          }
        />
        <PageLinks page="/dashboard/mocks" />
        {feedback}
        {view === 'list' && list && (
          <div className="p-5">
            <PanelHeading icon={FileText}>Saved mocks</PanelHeading>
            {!list.length && <p className="mt-4 text-sm text-content-muted">You have no saved mocks.</p>}
            <div className="mt-2 divide-y divide-subtle">
              {list.map((m) => (
                <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <button
                    disabled={!!busy}
                    onClick={() => open(m.id)}
                    className="min-w-0 flex-1 basis-52 break-words text-left font-semibold hover:text-accent"
                  >
                    {m.title}
                    <span className="mt-1 flex flex-wrap items-center gap-2 text-xs font-normal text-content-muted">
                      {m.kind === 'full' && <Chip>Full mock</Chip>}
                      {m.schedule.length > 0 && (
                        <Chip>
                          <CalendarDays className="size-3" />
                          {dayFormat.formatRange(
                            calendarDay(m.schedule[0].date),
                            calendarDay(m.schedule[m.schedule.length - 1].date)
                          )}
                        </Chip>
                      )}
                      {subjects.find((s) => s.id === m.student_subject_id)?.spec_name}
                    </span>
                  </button>
                  <Button size="sm" disabled={!!busy} onClick={() => open(m.id)}>
                    {m.in_progress ? 'Resume' : 'Open'}
                    <ArrowRight className="size-4" />
                  </Button>
                </div>
              ))}
            </div>
          </div>
        )}
        {view === 'new' && (
          <NewMock
            subjects={subjects}
            isLoading={isLoading}
            busy={!!busy}
            next={(subjectId, title, full) =>
              full ? startFull(subjectId, title) : create(subjectId, title)
            }
          />
        )}
      </Workspace>
    );

  if (!draft || !subject || !paper)
    return (
      <Workspace>
        {feedback}
        <div className="space-y-3 p-5">
          <p>{isLoading ? 'Loading subject…' : 'This subject is unavailable for editing.'}</p>
          <Button variant="secondary" onClick={leave}>
            All mocks
          </Button>
        </div>
      </Workspace>
    );

  const fixed = fixedMarkScheme(subject, paper.selected);
  // Nothing is sat yet, so only the first paper can be generated from setup.
  const blocked = outOfOrder({ papers: draft.papers, runs: {} }, paper.id);
  const slots = allocate(topics, paper, fixed);
  const distribution = new Map<string, number>();
  for (const slot of slots) distribution.set(slot.topic, (distribution.get(slot.topic) ?? 0) + slot.marks);
  const maxMarks = maxTotalMarks(subject);
  const invalidPaper = draft.papers.find((p) => !validMarks(p.totalMarks, subject));
  const invalidTime = draft.papers.find((p) => !validMinutes(p.minutes));
  const unset = chosen.some((p) => !sittable(topics, p, subject));
  const valid =
    draft.title.trim() &&
    !!chosen.length &&
    draft.papers.every((p) => p.name.trim()) &&
    !invalidPaper &&
    !invalidTime &&
    !!topics.length &&
    !unset;
  const later = draft.papers.filter((p) => !chosen.includes(p));
  const canGenerate = valid && !!slots.length && chosen.includes(paper);
  const sidebar = (
    <>
      <PanelHeading icon={Radar}>Paper overview</PanelHeading>
      <Panel className="space-y-3">
        <h2 className="break-words font-semibold">{paper.name}</h2>
        <div className="flex flex-wrap gap-2">
          {validMinutes(paper.minutes) && (
            <Chip>
              <Clock className="size-3" />
              {shortTime(paper.minutes)}
            </Chip>
          )}
          {validMarks(paper.totalMarks, subject) && (
            <Chip>
              {paper.totalMarks} {paper.totalMarks === 1 ? 'mark' : 'marks'}
            </Chip>
          )}
          {!!slots.length && (
            <Chip>
              {slots.length} {slots.length === 1 ? 'question' : 'questions'}
            </Chip>
          )}
        </div>
        {!slots.length ? (
          <p className="text-sm text-content-muted">Choose content and a mark total to preview the paper.</p>
        ) : (
          <>
            <MonoLabel>Marks by topic</MonoLabel>
            {[...distribution].map(([name, marks]) => (
              <div className="flex justify-between gap-3 text-sm" key={name}>
                <span>{name}</span>
                <strong>{marks}</strong>
              </div>
            ))}
            {paper.selected.length > slots.length && (
              <p className="text-sm text-warning">
                This paper samples {slots.length} of {paper.selected.length} selections.
                {slots.length < MAX_QUESTIONS
                  ? ' Increase the marks for more coverage.'
                  : ' Split the syllabus across papers to cover more.'}
              </p>
            )}
            {fixed === null && (
              <details className="text-sm text-content-muted">
                <summary className="cursor-pointer">Preview question topics</summary>
                <ol className="mt-2 list-decimal space-y-2 pl-5">
                  {slots.map((slot, i) => (
                    <li key={i}>
                      {slot.focus} · {slot.marks} {slot.marks === 1 ? 'mark' : 'marks'}
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </>
        )}
        {fixed?.length === 0 && paper.selected.length > 0 && (
          <p className="text-sm text-warning">Choose a single complete paper.</p>
        )}
        <div className="space-y-2 border-t border-subtle pt-3">
          <Button className="w-full" disabled={!canGenerate || !!busy || !!blocked} onClick={() => perform('generate')}>
            {busy.startsWith('Generating') ? 'Generating…' : 'Generate paper'}
          </Button>
          {blocked && <p className="text-sm text-content-muted">{blocked}</p>}
          {unset && (
            <p className="text-sm text-content-muted">
              Some selected topics give a paper no questions. Choose more before you save.
            </p>
          )}
          {!!later.length && !!chosen.length && (
            <p className="text-sm text-content-muted">
              {later.map((p) => p.name || 'A paper').join(', ')} {later.length === 1 ? 'has' : 'have'} no topics
              yet. You can choose them from this mock when you reach that paper. Only the last
              paper can be removed.
            </p>
          )}
        </div>
      </Panel>
      <PanelHeading icon={BookOpen}>All papers</PanelHeading>
      {draft.papers.map((p) => (
        <button
          type="button"
          key={p.id}
          disabled={!!busy}
          onClick={() => {
            setActive(p.id);
            setNotice('');
          }}
          className="flex w-full justify-between gap-2 text-left text-sm"
        >
          <span className="min-w-0 break-words">{p.name}</span>
          <span className="shrink-0 text-content-subtle">{p.selected.length} selected</span>
        </button>
      ))}
    </>
  );
  return (
    <Workspace>
      <PageHeader
        className="border-b border-subtle"
        icon={Timer}
        eyebrow="Mocks / Paper setup"
        title={getSubjectLabel(subject.subject)}
        description={getSavedSpecLabel(subject)}
        actions={
          <>
            <Button disabled={!!busy} variant="secondary" onClick={leave}>
              All mocks
            </Button>
            <Button disabled={!valid || !!busy} onClick={() => perform('save')}>
              <Check className="size-4" />
              Save mock
            </Button>
          </>
        }
      />
      <PageLinks page="/dashboard/mocks" />
      {feedback}
      <WorkspaceBody aside={sidebar}>
        <fieldset className="min-w-0 space-y-5 p-5" disabled={!!busy}>
          <label className="block text-sm font-medium">
            Mock name
            <input
              maxLength={100}
              value={draft.title}
              className={fieldStyles('mt-1')}
              onChange={(e) => {
                setNotice('');
                setDraft({ ...draft, title: e.target.value });
              }}
            />
          </label>
          <div className="flex flex-wrap gap-2 border-b border-subtle pb-4">
            {draft.papers.map((p, i) => (
              <Button
                key={p.id}
                aria-pressed={p.id === active}
                variant={active === p.id ? 'primary' : 'secondary'}
                size="sm"
                className="max-w-full break-all"
                onClick={() => {
                  setActive(p.id);
                  setNotice('');
                }}
              >
                {p.name || 'Paper ' + (i + 1)}
              </Button>
            ))}
            {/* Only the last paper can go, so the rest keep their order, and Paper 1 always stays. */}
            {draft.papers.length > 1 && paper === draft.papers[draft.papers.length - 1] && (
              <Button
                variant="danger-ghost"
                size="sm"
                className="ml-auto"
                onClick={() => {
                  if (paper.selected.length && !window.confirm('Remove ' + (paper.name || 'this paper') + ' and its topics?'))
                    return;
                  const rest = draft.papers.slice(0, -1);
                  replace(rest, rest[rest.length - 1].id);
                }}
              >
                <Trash2 className="size-4" />
                Remove paper
              </Button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm font-medium sm:grid-cols-[minmax(0,1fr)_10rem_7rem]">
            <label className="col-span-2 sm:col-span-1">
              Paper name
              <input
                maxLength={80}
                className={fieldStyles('mt-1')}
                value={paper.name}
                onChange={(e) => edit({ name: e.target.value })}
              />
            </label>
            <DurationField key={paper.id} minutes={paper.minutes} onChange={(minutes) => edit({ minutes })} />
            <label>
              Total marks
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={maxMarks}
                step={1}
                required
                disabled={fixed !== null}
                value={paper.totalMarks || ''}
                aria-invalid={!validMarks(paper.totalMarks, subject)}
                className={fieldStyles('mt-1')}
                onChange={(e) => edit({ totalMarks: Number(e.target.value) })}
              />
            </label>
          </div>
          {invalidTime && (
            <p role="alert" className="text-sm text-danger">
              Enter a time from {shortTime(MIN_MINUTES)} to {shortTime(MAX_MINUTES)} for{' '}
              {invalidTime.name || 'this paper'}.
            </p>
          )}
          {invalidPaper ? (
            <p role="alert" className="text-sm text-danger">
              Enter a whole number from 1 to {maxMarks} for {invalidPaper.name || 'this paper'}.
            </p>
          ) : (
            fixed === null && (
              <p className="text-sm text-content-muted">
                The number of questions adjusts to your marks and syllabus.
              </p>
            )
          )}
          <Syllabus
            key={active}
            topics={topics}
            papers={draft.papers}
            paper={paper}
            fixed={fixed !== null}
            onChange={(selected) => edit({ selected })}
          />
        </fieldset>
      </WorkspaceBody>
    </Workspace>
  );
}
