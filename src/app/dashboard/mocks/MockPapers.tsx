import Link from 'next/link';
import { FileText, Lock, Printer, Timer } from 'lucide-react';
import { Button, buttonStyles } from '@/components/ui/button';
import { Chip } from '@/components/ui/telemetry';
import { calendarDay, dayFormat, outOfOrder, shortTime, type Mock } from '@/lib/mocks/model';
import { paperPath } from '@/lib/papers/constants';

export function MockPapers({
  mock,
  busy,
  perform,
  chooseTopics,
  review,
}: {
  mock: Mock;
  busy: boolean;
  perform: (action: 'start' | 'generate' | 'print', paperId: string) => void;
  chooseTopics: (paperId: string) => void;
  review: (paperId: string) => void;
}) {
  const hasReady = mock.papers.some((p) => mock.runs[p.id]?.state === 'ready' && !outOfOrder(mock, p.id));
  return (
    <div className="px-5">
      <div className="divide-y divide-subtle">
        {mock.papers.map((paper) => {
          const run = mock.runs[paper.id];
          const ready = run?.state === 'ready';
          const printed = run?.state === 'printed';
          const marks = run?.marks ?? paper.totalMarks;
          // A paper with a result or a sheet out stays as it is; only sitting it waits its turn.
          const blocked = !run || ready ? outOfOrder(mock, paper.id) : null;
          const status = blocked
            ? 'Locked'
            : ready
              ? 'Ready'
              : printed
                ? 'On paper'
                : run?.report
                  ? Math.round(run.report.percentage) + '%'
                  : run
                    ? 'Unanswered'
                    : paper.selected.length
                      ? 'Set up'
                      : 'No topics yet';
          return (
            <section key={paper.id} className="flex flex-wrap items-center justify-between gap-4 py-5">
              <div className="min-w-0 flex-1 basis-56">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="min-w-0 break-words font-semibold">{paper.name}</h2>
                  <Chip tone={ready && !blocked ? 'success' : printed ? 'warning' : 'neutral'}>{status}</Chip>
                </div>
                <p className="mt-1.5 text-sm text-content-muted">
                  {shortTime(paper.minutes)} · {marks} {marks === 1 ? 'mark' : 'marks'}
                  {paper.date && ' · ' + dayFormat.format(calendarDay(paper.date))}
                </p>
              </div>
              {blocked ? (
                <p className="flex items-center gap-2 text-sm text-content-muted">
                  <Lock className="size-4 shrink-0" /> {blocked}
                </p>
              ) : ready ? (
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" disabled={busy} onClick={() => perform('print', paper.id)}>
                    <Printer className="size-4" /> Print and sit on paper
                  </Button>
                  <Button disabled={busy} onClick={() => perform('start', paper.id)}>
                    <Timer className="size-4" /> Start on screen
                  </Button>
                </div>
              ) : printed && run.printedPaperId ? (
                <Link href={paperPath(run.printedPaperId, true)} className={buttonStyles()}>
                  <FileText className="size-4" /> Continue on paper
                </Link>
              ) : run ? (
                <Button variant="secondary" disabled={busy} onClick={() => review(paper.id)}>
                  {run.report ? 'Review results' : 'Not marked: see why'}
                </Button>
              ) : paper.selected.length > 0 ? (
                <Button disabled={busy} onClick={() => perform('generate', paper.id)}>
                  Generate paper
                </Button>
              ) : (
                <Button disabled={busy} onClick={() => chooseTopics(paper.id)}>
                  Choose topics
                </Button>
              )}
            </section>
          );
        })}
      </div>
      {hasReady && (
        <p className="border-t border-subtle py-4 text-sm text-content-muted">
          On screen, the timer starts when you select Start on screen. On paper, you print the paper, time yourself,
          then photograph your answers to be marked.
        </p>
      )}
    </div>
  );
}
