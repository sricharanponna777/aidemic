import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Chip, Meter, Workspace, WorkspaceBody, PanelHeading, Panel, PageLinks, QuestionNumber } from '@/components/ui/telemetry';
import { PageHeader } from '@/components/ui/feedback';
import { MathAnswerEditor } from '@/components/MathAnswerEditor';
import { MarkdownContent } from '@/components/MarkdownContent';
import { ListeningPlayer } from '@/components/ListeningPlayer';
import { answerToText } from '@/lib/richText';
import { findMissingAnswers, missingAnswerMessage } from '@/lib/lowEffort';
import type { Mock, Paper } from '@/lib/mocks/model';
import { message, readMock, request, RequestError, send } from './client';

export function Sitting({
  initial,
  paper,
  finish,
}: {
  initial: Mock;
  paper: Paper;
  finish: (mock: Mock) => void;
}) {
  const run = initial.runs[paper.id];
  const [answers, setAnswers] = useState(run.answers);
  const [index, setIndex] = useState(0);
  const [status, setStatus] = useState('Saved');
  const [error, setError] = useState('');
  const [ending, setEnding] = useState(run.state === 'locked');
  const [remaining, setRemaining] = useState(() => Math.max(0, run.deadline - initial.now));
  const [until] = useState(() => Date.now() + run.deadline - initial.now);
  const current = useRef(initial);
  const edits = useRef(run.answers);
  const pending = useRef(Promise.resolve());
  const sealed = useRef(false);
  const lastSaved = useRef(run.answers);
  const saving = useRef(false);
  const busy = useRef(false);
  const question = run.questions[index];
  const count = answers.filter((a) => a.trim()).length;

  const submit = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    sealed.current = true;
    setEnding(true);
    setError('');
    setStatus('Submitting…');
    try {
      await pending.current;
      let mock = current.current;
      if (mock.runs[paper.id].state === 'live') {
        mock = await send({
          action: 'submit',
          id: mock.id,
          version: mock.version,
          paperId: paper.id,
          runId: run.id,
          answers: edits.current,
        });
        current.current = mock;
      }
      if (mock.runs[paper.id].state === 'locked') {
        setStatus('Marking your answers…');
        await request('/api/ai/mark-answers', { mockId: mock.id, mockPaperId: paper.id, runId: run.id });
        mock = await readMock(mock.id);
      }
      finish(mock);
    } catch (e) {
      setError(message(e));
      // An answer that doesn't answer its question: the paper is still live, so back to writing.
      if (e instanceof RequestError && e.status === 422 && current.current.runs[paper.id].state === 'live') {
        sealed.current = false;
        setEnding(false);
        setStatus('Not submitted');
      } else {
        setStatus('Submission incomplete');
      }
      busy.current = false;
    }
  }, [paper.id, run.id, finish]);

  useEffect(() => {
    function tick() {
      const ms = Math.max(0, until - Date.now());
      setRemaining(ms);
      if ((ms === 0 || run.state === 'locked') && !sealed.current) void submit();
    }
    const start = setTimeout(tick, 0);
    const timer = setInterval(tick, 500);
    return () => {
      clearTimeout(start);
      clearInterval(timer);
    };
  }, [until, submit, run.state]);

  useEffect(() => {
    if (ending) return;
    // Throttle rather than debounce so continuous typing is saved too.
    function flush() {
      const snapshot = edits.current;
      if (sealed.current || saving.current || lastSaved.current === snapshot) return;
      saving.current = true;
      pending.current = (async () => {
        const mock = current.current;
        try {
          if (mock.runs[paper.id].state !== 'live') return;
          current.current = await send({
            action: 'answers',
            id: mock.id,
            version: mock.version,
            paperId: paper.id,
            runId: run.id,
            answers: snapshot,
          });
          lastSaved.current = snapshot;
          if (edits.current === snapshot && !sealed.current) {
            setStatus('Saved');
            setError('');
          }
        } catch (e) {
          setError(message(e));
          setStatus('Unsaved');
        } finally {
          saving.current = false;
        }
      })();
    }
    function warn(event: BeforeUnloadEvent) {
      if (lastSaved.current !== edits.current && !sealed.current) event.preventDefault();
    }
    const timer = setInterval(flush, 1000);
    window.addEventListener('beforeunload', warn);
    document.addEventListener('visibilitychange', flush);
    return () => {
      clearInterval(timer);
      window.removeEventListener('beforeunload', warn);
      document.removeEventListener('visibilitychange', flush);
    };
  }, [ending, paper.id, run.id]);
  function update(value: string) {
    if (sealed.current || Date.now() >= until) return;
    const next = [...edits.current];
    next[index] = value;
    edits.current = next;
    setAnswers(next);
    setStatus('Saving…');
  }
  const seconds = Math.ceil(remaining / 1000);
  return (
    <Workspace>
      <PageHeader
        className="border-b border-subtle"
        title={paper.name}
        eyebrow={initial.title}
        actions={
          <>
            <Chip>{status}</Chip>
            {!ending && (
              <Chip tone={seconds < 300 ? 'danger' : 'neutral'}>
                <Clock className="size-4" />
                {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
              </Chip>
            )}
          </>
        }
      />
      {error && (
        <p className="p-4 text-danger" role="alert">
          {error}{' '}
          {ending && (
            <Button variant="secondary" onClick={submit}>
              Retry submission
            </Button>
          )}
        </p>
      )}
      {ending ? (
        <p role="status" className="p-8 text-center">
          {status} Your answers are locked.
        </p>
      ) : (
        <WorkspaceBody
          aside={
            <>
              <PanelHeading>
                {count} of {answers.length} answered
              </PanelHeading>
              <Meter fraction={count / answers.length} label="Answered" />
              <div className="flex flex-wrap gap-2">
                {answers.map((a, i) => (
                  <button
                    key={i}
                    onClick={() => setIndex(i)}
                    aria-label={'Question ' + (i + 1) + (a ? ' answered' : ' unanswered')}
                    aria-current={index === i ? 'step' : undefined}
                    className={
                      'size-10 rounded-md border font-mono text-sm ' +
                      (index === i
                        ? 'border-accent bg-accent text-accent-fg'
                        : a
                          ? 'border-success/40 bg-success-muted text-success'
                          : 'border-subtle bg-surface')
                    }
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
              <p className="text-sm text-content-muted">
                The clock keeps running if you leave. When time runs out, the paper is marked only if every question
                has a real answer.
              </p>
              <Button
                className="w-full"
                disabled={!count}
                onClick={() => {
                  const missing = findMissingAnswers(run.questions, edits.current);
                  if (missing.length > 0) {
                    setError(missingAnswerMessage(missing));
                    setIndex(missing[0]);
                    return;
                  }
                  if (window.confirm('Submit now? You cannot edit answers after submission.')) void submit();
                }}
              >
                Submit mock
              </Button>
            </>
          }
        >
          <div className="space-y-5 p-5">
            <div className="flex justify-between">
              <Button className="font-bold!" disabled={!index} onClick={() => setIndex(index - 1)}>
                <ChevronLeft className="size-4" />
                Previous
              </Button>
              <Button
                className="font-bold!"
                disabled={index === answers.length - 1}
                onClick={() => setIndex(index + 1)}
              >
                Next
                <ChevronRight className="size-4" />
              </Button>
            </div>
            {run.source && (
              <details className="rounded-lg border border-subtle p-4">
                <summary className="cursor-pointer font-semibold">Source material</summary>
                <MarkdownContent className="mt-4" content={run.source} />
              </details>
            )}
            <div className="flex items-center justify-between gap-2">
              <h2>
                <QuestionNumber number={index + 1} of={answers.length} />
              </h2>
              <Chip>{question.marks} marks</Chip>
            </div>
            {question.listening ? (
              <ListeningPlayer
                key={index}
                src={`/api/mocks/audio?mock=${initial.id}&paper=${paper.id}&q=${index}`}
                plays={question.listening.plays}
                countKey={`aidemic-listen:${run.id}:${index}`}
              />
            ) : null}
            <MarkdownContent className="text-lg font-semibold" content={question.question} />
            {question.questionType === 'mcq' ? (
              question.options.map((option, i) => {
                const letter = 'ABCD'[i];
                return (
                  <button
                    key={i}
                    className={
                      'flex w-full gap-3 rounded-lg border p-4 text-left ' +
                      (answers[index] === letter ? 'border-accent bg-accent-muted' : 'border-subtle')
                    }
                    aria-pressed={answers[index] === letter}
                    onClick={() => update(letter)}
                  >
                    {letter}. <MarkdownContent inline content={option} />
                  </button>
                );
              })
            ) : (
              <MathAnswerEditor key={index} value={answers[index]} onChange={update} rows={7} characters={run.characters} />
            )}
          </div>
        </WorkspaceBody>
      )}
    </Workspace>
  );
}

export function Results({ mock, paper, back }: { mock: Mock; paper: Paper; back: () => void }) {
  const run = mock.runs[paper.id];
  const report = run.report;
  return (
    <Workspace>
      <PageHeader
        title={
          report
            ? report.totalMarksAwarded +
              ' / ' +
              report.totalAvailableMarks +
              ' marks · ' +
              Math.round(report.percentage) +
              '%'
            : 'Not marked'
        }
        eyebrow={mock.title + ' / ' + paper.name}
        actions={
          <Button variant="secondary" onClick={back}>
            Back to papers
          </Button>
        }
      />
      <PageLinks page="/dashboard/mocks" />
      <div className="space-y-4 p-5">
        {!report ? (
          <p>Time ran out before every question had a real answer, so this paper was not marked and no score was recorded.</p>
        ) : (
          <>
            <MarkdownContent content={report.summary} />
            {run.source && (
              <details>
                <summary>Source material</summary>
                <MarkdownContent content={run.source} />
              </details>
            )}
            {report.markedAnswers.map((a) => {
              const q = run.questions[a.questionIndex];
              return (
                <Panel key={a.questionIndex} className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2>
                      <QuestionNumber number={a.questionIndex + 1} />
                    </h2>
                    <Chip>
                      {a.marksAwarded} / {a.maxMarks}
                    </Chip>
                  </div>
                  <MarkdownContent className="font-semibold" content={q.question} />
                  {q.options.map((opt, i) => (
                    <MarkdownContent key={i} content={'ABCD'[i] + '. ' + opt} />
                  ))}
                  {run.transcripts?.[a.questionIndex] ? (
                    <details className="rounded-lg border border-subtle p-3">
                      <summary className="cursor-pointer font-semibold">What the recording said</summary>
                      <MarkdownContent className="mt-2" content={run.transcripts[a.questionIndex]} />
                    </details>
                  ) : null}
                  <PanelHeading>Your answer</PanelHeading>
                  <MarkdownContent content={answerToText(run.answers[a.questionIndex]) || 'Unanswered'} />
                  <PanelHeading>Feedback</PanelHeading>
                  <MarkdownContent content={a.feedback} />
                  {a.exemplarAnswer && (
                    <>
                      <PanelHeading>Example answer</PanelHeading>
                      <MarkdownContent content={a.exemplarAnswer} />
                    </>
                  )}
                </Panel>
              );
            })}
          </>
        )}
      </div>
    </Workspace>
  );
}
