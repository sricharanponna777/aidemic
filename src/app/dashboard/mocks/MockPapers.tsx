import { Timer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/telemetry';
import type { Mock } from '@/lib/mocks/model';

export function MockPapers({
  mock,
  busy,
  perform,
  review,
}: {
  mock: Mock;
  busy: boolean;
  perform: (action: 'start' | 'generate', paperId: string) => void;
  review: (paperId: string) => void;
}) {
  const hasReady = mock.papers.some((p) => mock.runs[p.id]?.state === 'ready');
  const needsSetup = mock.papers.every((p) => !mock.runs[p.id] && !p.selected.length);
  return (
    <div className="px-5">
      <div className="divide-y divide-subtle">
        {mock.papers.map((paper) => {
          const run = mock.runs[paper.id];
          const ready = run?.state === 'ready';
          const marks = run?.marks ?? paper.totalMarks;
          const status = ready
            ? 'Ready'
            : run?.report
              ? Math.round(run.report.percentage) + '%'
              : run
                ? 'Unanswered'
                : paper.selected.length
                  ? 'Set up'
                  : 'No syllabus selected';
          return (
            <section key={paper.id} className="flex flex-wrap items-center justify-between gap-4 py-5">
              <div className="min-w-0 flex-1 basis-56">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="min-w-0 break-words font-semibold">{paper.name}</h2>
                  <Chip tone={ready ? 'success' : 'neutral'}>{status}</Chip>
                </div>
                <p className="mt-1.5 text-sm text-content-muted">
                  {paper.minutes} min · {marks} {marks === 1 ? 'mark' : 'marks'}
                </p>
              </div>
              {ready ? (
                <Button disabled={busy} onClick={() => perform('start', paper.id)}>
                  <Timer className="size-4" /> Start timed mock
                </Button>
              ) : run ? (
                <Button variant="secondary" disabled={busy} onClick={() => review(paper.id)}>
                  {run.report ? 'Review results' : 'Review unanswered paper'}
                </Button>
              ) : paper.selected.length > 0 ? (
                <Button disabled={busy} onClick={() => perform('generate', paper.id)}>
                  Generate paper
                </Button>
              ) : null}
            </section>
          );
        })}
      </div>
      {(hasReady || needsSetup) && (
        <div className="space-y-1 border-t border-subtle py-4 text-sm text-content-muted">
          {hasReady && <p>The timer starts when you select Start timed mock.</p>}
          {needsSetup && <p>To choose a syllabus for your papers, go to All mocks and select Edit.</p>}
        </div>
      )}
    </div>
  );
}
