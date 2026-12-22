'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Pencil,
  Trash2,
  BookOpen,
  Check,
  Clock,
  FileText,
  Lock,
  Plus,
  Radar,
  Timer,
} from 'lucide-react';
import { useUserSubjects } from '@/hooks/useUserSubjects';
import { Button, buttonStyles } from '@/components/ui/button';
import { PageHeader, EmptyState } from '@/components/ui/feedback';
import { fieldStyles } from '@/components/ui/field';
import { Workspace, WorkspaceBody, PanelHeading, Panel, Chip, MonoLabel } from '@/components/ui/telemetry';
import { getPaperCount, getSubjectLabel, getSavedSpecLabel } from '@/lib/ai/subjectConfig';
import {
  pendingPaper,
  outOfOrder,
  allocate,
  durations,
  fixedMarkScheme,
  FIXED_TOTAL,
  MAX_QUESTIONS,
  maxTotalMarks,
  validMarks,
  newPaper,
  sameSettings,
  type Draft,
  type Mock,
  type Paper,
  type Topic,
  type Summary,
} from '@/lib/mocks/model';
import { fullMockStatus } from '@/lib/mocks/realPapers';
import type { FullTemplate } from '@/lib/mocks/full';
import { Syllabus } from './Syllabus';
import { FullMockSetup } from './FullMockSetup';
import { MockPapers } from './MockPapers';
import { Sitting, Results } from './Sitting';
import { readMock, request, message, send } from './client';

export default function MocksPage() {
  const router = useRouter();
  const { subjects, isLoading, error: subjectError } = useUserSubjects();
  const [view, setView] = useState<'list' | 'new' | 'full' | 'papers' | 'edit' | 'review'>('list');
  const [fullSetup, setFullSetup] = useState<{ subjectId: string; template: FullTemplate } | null>(null);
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
  const run = saved?.runs[active];
  const pending = saved && pendingPaper(saved);
  const dirty =
    view === 'edit' &&
    !!draft &&
    (!saved || draft.title !== saved.title || JSON.stringify(draft.papers) !== JSON.stringify(saved.papers));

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
    async (id: string, editing = false) => {
      setBusy(editing ? 'Loading setup…' : 'Opening mock…');
      setNotice('');
      setError('');
      try {
        const mock = await readMock(id);
        const live = pendingPaper(mock);
        if (editing && !live) {
          const syllabus = await request<Topic[]>('/api/mocks?subject=' + mock.student_subject_id);
          setTopics(syllabus);
          remember(mock);
          // Legacy empty English papers had no selection to infer the fixed total from.
          if (syllabus.some((t) => t.id === 'aqa-1')) {
            setDraft({
              ...mock,
              papers: mock.papers.map((p) => (p.selected.length ? p : { ...p, totalMarks: FIXED_TOTAL })),
            });
          }
          setView('edit');
        } else {
          remember(mock);
          setView('papers');
        }
        setActive((live ?? mock.papers[0]).id);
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

  async function remove(mock: Summary) {
    if (
      !window.confirm(
        'Delete “' +
          mock.title +
          '” and all its papers? This cannot be undone. Previous scores will stay in your practice history.'
      )
    )
      return;
    setBusy('Deleting mock…');
    setError('');
    setNotice('');
    try {
      await request('/api/mocks', { action: 'delete', id: mock.id, version: mock.version });
      setList((items) => items?.filter((item) => item.id !== mock.id) ?? null);
      setNotice('Mock deleted.');
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  }

  async function create(subjectId: string) {
    const course = subjects.find((s) => s.id === subjectId);
    if (!course) return;
    setBusy('Loading syllabus…');
    setError('');
    setNotice('');
    try {
      const syllabus = await request<Topic[]>('/api/mocks?subject=' + course.id);
      const papers = Array.from({ length: Math.max(1, getPaperCount(course)) }, (_, i) => newPaper(i + 1, course));
      setDraft({ title: getSubjectLabel(course.subject) + ' mock', student_subject_id: course.id, papers });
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

  async function startFull(subjectId: string) {
    setBusy('Loading the real papers…');
    setError('');
    setNotice('');
    try {
      const template = await request<FullTemplate>('/api/mocks?full=1&subject=' + subjectId);
      setFullSetup({ subjectId, template });
      setView('full');
      window.history.replaceState(null, '', window.location.pathname);
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy('');
    }
  }

  async function createFull(title: string, choices: Record<string, string[]>) {
    if (!fullSetup) return;
    setBusy('Creating your full mock…');
    setError('');
    try {
      const mock = await send({ action: 'create-full', student_subject_id: fullSetup.subjectId, title, choices });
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
      if (!mock || dirty) {
        mock = await send({
          action: 'save',
          id: saved?.id,
          version: saved?.version,
          title: draft.title,
          papers: draft.papers,
          student_subject_id: draft.student_subject_id,
        });
        remember(mock);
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
        router.push('/dashboard/ai-questions/paper/' + sheet);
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
        {feedback}
        <MockPapers
          mock={saved}
          busy={!!busy}
          perform={perform}
          review={(id) => {
            setActive(id);
            setNotice('');
            setError('');
            setView('review');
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
        {feedback}
        <FullMockSetup
          template={fullSetup.template}
          defaultTitle={(course ? getSubjectLabel(course.subject) + ' ' : '') + 'full mock'}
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
          title={view === 'new' ? 'Create a mock' : 'Mocks'}
          icon={Timer}
          eyebrow="Mocks / Timed exams"
          description={
            view === 'new'
              ? 'A full mock is the real exam: every paper, with its topics, marks and time. A custom mock is one you design.'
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
                      {subjects.find((s) => s.id === m.student_subject_id)?.spec_name}
                    </span>
                  </button>
                  <div className="flex flex-wrap items-center gap-1">
                    {!m.in_progress && (
                      <>
                        {m.kind !== 'full' && (
                          <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => open(m.id, true)}>
                            <Pencil className="size-4" />
                            Edit
                          </Button>
                        )}
                        <Button size="sm" variant="danger-ghost" disabled={!!busy} onClick={() => remove(m)}>
                          <Trash2 className="size-4" />
                          Delete
                        </Button>
                      </>
                    )}
                    <Button size="sm" disabled={!!busy} onClick={() => open(m.id)}>
                      {m.in_progress ? 'Resume' : 'Open'}
                      <ArrowRight className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        {view === 'new' && (
          <div className="space-y-4 p-5">
            {isLoading ? (
              <p>Loading subjects…</p>
            ) : !subjects.length ? (
              <EmptyState
                title="Add a subject first"
                description="Your course determines which topics you can choose."
                action={
                  <Link href="/dashboard/subjects" className={buttonStyles()}>
                    Add subjects
                  </Link>
                }
              />
            ) : (
              subjects.map((s) => {
                const full = fullMockStatus(s);
                return (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-subtle p-4"
                  >
                    <span className="min-w-0 flex-1 basis-56">
                      <span className="block font-semibold">{getSubjectLabel(s.subject)}</span>
                      <span className="text-sm text-content-muted">{getSavedSpecLabel(s)}</span>
                      {full && !full.available && (
                        <span className="mt-1 block text-xs text-content-subtle">
                          Full mock not available yet. {full.reason}
                        </span>
                      )}
                    </span>
                    <span className="flex flex-wrap gap-2">
                      <Button variant="secondary" disabled={!!busy} onClick={() => create(s.id)}>
                        <Plus className="size-4" />
                        Custom mock
                      </Button>
                      {full?.available && (
                        <Button disabled={!!busy} onClick={() => startFull(s.id)}>
                          <Lock className="size-4" />
                          Full mock
                        </Button>
                      )}
                    </span>
                  </div>
                );
              })
            )}
          </div>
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
  const changed = saved?.papers.find((p) => p.id === active);
  const current = changed && sameSettings(changed, paper) ? run : undefined;
  // The runs saving would keep, as retainRuns does: an edited paper loses its result.
  const kept: Mock['runs'] = {};
  for (const p of draft.papers) {
    const old = saved?.papers.find((o) => o.id === p.id);
    if (old && saved?.runs[p.id] && sameSettings(old, p)) kept[p.id] = saved.runs[p.id];
  }
  const blocked = outOfOrder({ papers: draft.papers, runs: kept }, paper.id);
  const slots = allocate(topics, paper, current?.questionMarks ?? fixed);
  const distribution = new Map<string, number>();
  for (const slot of slots) distribution.set(slot.topic, (distribution.get(slot.topic) ?? 0) + slot.marks);
  const maxMarks = maxTotalMarks(subject);
  const invalidPaper = draft.papers.find((p) => !validMarks(p.totalMarks, subject));
  const valid = draft.title.trim() && draft.papers.every((p) => p.name.trim()) && !invalidPaper && !!topics.length;
  const canGenerate = valid && !!slots.length;
  const sidebar = (
    <>
      <PanelHeading icon={Radar}>Paper overview</PanelHeading>
      <Panel className="space-y-3">
        <h2 className="break-words font-semibold">{paper.name}</h2>
        <div className="flex flex-wrap gap-2">
          <Chip>
            <Clock className="size-3" />
            {paper.minutes} min
          </Chip>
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
        {run && !current && (
          <p className="text-sm text-warning">
            Saving these changes clears the current paper preview. Previous scores stay in your practice history.
          </p>
        )}
        <div className="space-y-2 border-t border-subtle pt-3">
          <Button
            className="w-full"
            variant={current ? 'secondary' : 'primary'}
            disabled={!canGenerate || !!busy || !!blocked}
            onClick={() => perform('generate')}
          >
            {busy.startsWith('Generating')
              ? 'Generating…'
              : current
                ? 'Generate fresh questions'
                : 'Generate paper'}
          </Button>
          {blocked && <p className="text-sm text-content-muted">{blocked}</p>}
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
        eyebrow={saved ? 'Mocks / Edit mock' : 'Mocks / Paper setup'}
        title={saved ? <span className="break-words">{saved.title}</span> : getSubjectLabel(subject.subject)}
        description={getSavedSpecLabel(subject)}
        actions={
          <>
            <Button disabled={!!busy} variant="secondary" onClick={leave}>
              All mocks
            </Button>
            <Button disabled={!valid || !!busy || !dirty} onClick={() => perform('save')}>
              <Check className="size-4" />
              {dirty ? 'Save mock' : 'Saved'}
            </Button>
          </>
        }
      />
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
            <Button
              variant="ghost"
              size="sm"
              disabled={draft.papers.length >= 12}
              onClick={() => {
                let n = draft.papers.length + 1;
                while (draft.papers.some((p) => p.name === 'Paper ' + n)) n++;
                const created = newPaper(n, subject);
                replace([...draft.papers, created], created.id);
              }}
            >
              <Plus className="size-4" />
              Add paper
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-3 text-sm font-medium sm:grid-cols-[minmax(0,1fr)_7rem_7rem]">
            <label className="col-span-2 sm:col-span-1">
              Paper name
              <input
                maxLength={80}
                className={fieldStyles('mt-1')}
                value={paper.name}
                onChange={(e) => edit({ name: e.target.value })}
              />
            </label>
            <label>
              Duration
              <select
                value={paper.minutes}
                className={fieldStyles('mt-1')}
                onChange={(e) => edit({ minutes: Number(e.target.value) })}
              >
                {durations.map((n) => (
                  <option key={n} value={n}>
                    {n} min
                  </option>
                ))}
              </select>
            </label>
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
