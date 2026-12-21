import { useState } from 'react';
import { Clock, Lock, Radar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fieldStyles } from '@/components/ui/field';
import { Chip, MonoLabel, Panel, PanelHeading, Stat, WorkspaceBody } from '@/components/ui/telemetry';
import { timeAllowed } from '@/lib/mocks/model';
import type { FullChoiceView, FullTemplate } from '@/lib/mocks/full';

/** Option sets the student actually chooses in: the syllabus offers more than are sat. */
const choosable = (choice: FullChoiceView) => choice.options.length > choice.count;

/**
 * A full mock before it exists: the real papers, fixed, and the one decision the student
 * makes -- which options they studied. The choices lock when the mock is created; the
 * server rebuilds every paper from the table, so nothing here is trusted beyond them.
 */
export function FullMockSetup({
  template,
  defaultTitle,
  busy,
  create,
}: {
  template: FullTemplate;
  defaultTitle: string;
  busy: boolean;
  create: (title: string, choices: Record<string, string[]>) => void;
}) {
  const [title, setTitle] = useState(defaultTitle);
  const [choices, setChoices] = useState<Record<string, string[]>>({});
  const open = template.papers.flatMap((p) => p.blocks.flatMap((b) => b.chooses)).filter(choosable);
  const done = open.every((c) => (choices[c.key]?.length ?? 0) === c.count);
  const marks = template.papers.reduce((sum, p) => sum + p.marks, 0);
  const minutes = template.papers.reduce((sum, p) => sum + p.minutes, 0);

  function pick({ key, count }: FullChoiceView, id: string, on: boolean) {
    setChoices((prev) => {
      const current = prev[key] ?? [];
      const next = count === 1 ? [id] : on ? [...current, id].slice(-count) : current.filter((x) => x !== id);
      return { ...prev, [key]: next };
    });
  }

  return (
    <WorkspaceBody
      aside={
        <>
          <PanelHeading icon={Radar}>The real exam</PanelHeading>
          <div className="grid grid-cols-2 gap-2">
            <Stat label="Papers" value={template.papers.length} />
            <Stat label="Marks" value={marks} />
          </div>
          <Stat label="Time in all" value={timeAllowed(minutes)} />
          <Panel className="space-y-2 text-sm text-content-muted">
            <p className="flex items-start gap-2">
              <Lock className="mt-0.5 size-4 shrink-0" />
              Topics, marks and timing follow the exam board&apos;s papers and cannot be changed.
            </p>
            {open.length > 0 && (
              <p>
                Choose the options you study. They are fixed once the mock is created. If one of yours is not
                listed, it has not been added to the syllabus yet.
              </p>
            )}
          </Panel>
        </>
      }
    >
      <fieldset className="min-w-0 space-y-5 p-5" disabled={busy}>
        <label className="block text-sm font-medium">
          Mock name
          <input
            maxLength={100}
            value={title}
            className={fieldStyles('mt-1')}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        {template.papers.map((paper) => (
          <section key={paper.real} className="space-y-3 border-t border-subtle pt-4">
            <PanelHeading
              aside={
                <span className="flex flex-wrap gap-2">
                  <Chip>
                    <Clock className="size-3" />
                    {timeAllowed(paper.minutes)}
                  </Chip>
                  <Chip>{paper.marks} marks</Chip>
                </span>
              }
            >
              {paper.name}
            </PanelHeading>
            {paper.title && <p className="text-sm font-semibold">{paper.title}</p>}
            {paper.blocks.map((block, i) => (
              <div key={i} className="space-y-2 rounded-lg border border-subtle p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <MonoLabel>{block.label || 'Content'}</MonoLabel>
                  {paper.blocks.length > 1 && (
                    <span className="text-xs text-content-subtle">{block.marks} marks</span>
                  )}
                </div>
                {block.topics.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5">
                    {block.topics.map((t) => (
                      <li key={t.id}>
                        <Chip>{t.name}</Chip>
                      </li>
                    ))}
                  </ul>
                )}
                {block.chooses.map((choice) =>
                  !choosable(choice) ? (
                    <ul key={choice.key} className="flex flex-wrap gap-1.5">
                      {choice.options.map((o) => (
                        <li key={o.id}>
                          <Chip>{o.name}</Chip>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div key={choice.key} role="group" aria-label={choice.label} className="space-y-1">
                      <p className="text-sm text-content-muted">
                        {choice.label}: choose {choice.count === 1 ? 'one' : choice.count}
                      </p>
                      {choice.options.map((o) => (
                        <label
                          key={o.id}
                          className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-2 text-sm hover:bg-surface-sunken"
                        >
                          <input
                            type={choice.count === 1 ? 'radio' : 'checkbox'}
                            name={choice.key}
                            className="mt-0.5 size-4 shrink-0 accent-accent"
                            checked={choices[choice.key]?.includes(o.id) ?? false}
                            onChange={(e) => pick(choice, o.id, e.target.checked)}
                          />
                          {o.name}
                        </label>
                      ))}
                    </div>
                  )
                )}
              </div>
            ))}
          </section>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-subtle pt-4">
          <p className="text-sm text-content-muted">
            {done ? 'Each paper is generated when you open it.' : 'Choose an option for every section first.'}
          </p>
          <Button disabled={!done || !title.trim()} onClick={() => create(title.trim(), choices)}>
            <Lock className="size-4" />
            Create full mock
          </Button>
        </div>
      </fieldset>
    </WorkspaceBody>
  );
}
