import { useState } from 'react';
import { ChevronDown, Search, ArrowRightLeft } from 'lucide-react';
import { fieldStyles } from '@/components/ui/field';
import { Button } from '@/components/ui/button';
import { Chip, PanelHeading } from '@/components/ui/telemetry';
import { changeSelection, leaves, moveSelections, type Topic, type Paper } from '@/lib/mocks/model';

export function Syllabus({
  topics,
  paper,
  papers,
  onChange,
  fixed,
}: {
  topics: Topic[];
  paper: Paper;
  papers: Paper[];
  onChange: (ids: string[]) => void;
  fixed: boolean;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string[]>([]);
  const match = (name: string) => name.toLowerCase().includes(query.toLowerCase().trim());
  const list = topics.filter((t) => match(t.name) || t.children.some((c) => match(c.name)));
  const overlap = (ids: string[]) =>
    papers
      .filter((p) => p.id !== paper.id && p.selected.some((id) => ids.includes(id)))
      .map((p) => p.name)
      .join(', ');
  const toggle = (ids: string[], checked: boolean) =>
    onChange(fixed ? (checked ? ids : []) : changeSelection(paper.selected, ids, checked));
  const unknown = paper.selected.filter((id) => !topics.some((t) => leaves(t).some((c) => c.id === id)));
  return (
    <section>
      <PanelHeading
        className="mb-2"
        aside={
          <Button variant="ghost" size="sm" disabled={!paper.selected.length} onClick={() => onChange([])}>
            Clear selection
          </Button>
        }
      >
        Choose syllabus
      </PanelHeading>
      {fixed ? (
        <p className="mb-3 text-sm text-content-muted">
          Each AQA GCSE English Language paper is worth 80 marks. Choose one format.
        </p>
      ) : (
        <label className="relative mb-3 block">
          <Search className="absolute left-3 top-3 size-4 text-content-subtle" />
          <input
            type="search"
            aria-label="Search syllabus"
            className={fieldStyles('pl-10')}
            placeholder="Search topics and subtopics"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      )}
      {unknown.length > 0 && (
        <p role="alert" className="text-warning">
          {unknown.length} selections are no longer on this course.{' '}
          <Button variant="secondary" onClick={() => toggle(unknown, false)}>
            Remove unavailable selections
          </Button>
        </p>
      )}
      {!list.length && (
        <p className="py-6 text-sm text-content-muted">
          {topics.length
            ? 'No matching topics. Try another search.'
            : 'The syllabus for this course is unavailable.'}
        </p>
      )}
      <div className="divide-y divide-subtle border-y border-subtle">
        {list.map((t) => {
          const ids = leaves(t).map((c) => c.id);
          const chosen = ids.filter((id) => paper.selected.includes(id)).length;
          const expanded = !!query.trim() || open.includes(t.id);
          const shared = overlap(ids);
          return (
            <div key={t.id}>
              <div className="flex items-center gap-3 py-2.5">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 py-1 text-sm font-semibold">
                  <input
                    type="checkbox"
                    className="size-4 shrink-0 accent-accent"
                    checked={chosen === ids.length}
                    ref={(el) => {
                      if (el) el.indeterminate = chosen > 0 && chosen < ids.length;
                    }}
                    onChange={(e) => toggle(ids, e.target.checked)}
                  />
                  <span>
                    {t.name}
                    {shared && (
                      <span className="block text-xs font-normal text-content-subtle">Also on {shared}</span>
                    )}
                  </span>
                </label>
                {t.children.length > 0 && (
                  <button
                    type="button"
                    className="flex items-center gap-2 p-1.5"
                    aria-label={'Show subtopics for ' + t.name}
                    aria-expanded={expanded}
                    onClick={() => {
                      setQuery('');
                      setOpen(changeSelection(open, [t.id], !expanded));
                    }}
                  >
                    <Chip tone={chosen ? 'success' : 'neutral'}>
                      {chosen} of {ids.length}
                    </Chip>
                    <ChevronDown className={'size-4 ' + (expanded ? 'rotate-180' : '')} />
                  </button>
                )}
              </div>
              {expanded && t.children.length > 0 && (
                <div className="mb-2 border-l border-subtle pl-4 ml-2">
                  {t.children
                    .filter((c) => match(t.name) || match(c.name))
                    .map((c) => {
                      const also = overlap([c.id]);
                      return (
                        <label
                          key={c.id}
                          className="flex cursor-pointer items-start gap-3 rounded-md px-2 py-2.5 text-sm text-content-muted hover:bg-surface-sunken"
                        >
                          <input
                            type="checkbox"
                            className="mt-0.5 size-4 shrink-0 accent-accent"
                            checked={paper.selected.includes(c.id)}
                            onChange={(e) => toggle([c.id], e.target.checked)}
                          />
                          <span>
                            {c.name}
                            {also && <span className="block text-xs text-content-subtle">Also on {also}</span>}
                          </span>
                        </label>
                      );
                    })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function Transfer({
  papers,
  paper,
  topics,
  close,
  apply,
}: {
  papers: Paper[];
  paper: Paper;
  topics: Topic[];
  close: () => void;
  apply: (papers: Paper[], target: string) => void;
}) {
  const others = papers.filter((p) => p.id !== paper.id);
  const [to, setTo] = useState(others[0].id);
  const [ids, setIds] = useState(paper.selected);
  const target = others.find((p) => p.id === to)!;
  const shared = ids.filter((id) => target.selected.includes(id)).length;
  const choices = topics.flatMap(leaves).filter((c) => paper.selected.includes(c.id));
  return (
    <section className="space-y-4">
      <PanelHeading icon={ArrowRightLeft}>Move content from {paper.name}</PanelHeading>
      <label className="block text-sm">
        Destination paper
        <select className={fieldStyles('mt-1')} value={to} onChange={(e) => setTo(e.target.value)}>
          {others.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <div className="max-h-80 overflow-y-auto divide-y divide-subtle">
        {choices.map((c) => (
          <label key={c.id} className="flex gap-3 py-2 text-sm">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-accent"
              checked={ids.includes(c.id)}
              onChange={(e) => setIds(changeSelection(ids, [c.id], e.target.checked))}
            />
            {c.name}
            {target.selected.includes(c.id) && ' (already included)'}
          </label>
        ))}
      </div>
      <p className="text-sm text-content-muted">
        {ids.length - shared} new · {shared} already on {target.name}. Its {target.minutes} minutes and{' '}
        {target.totalMarks} marks stay the same.
      </p>
      <p className="text-sm">
        Moving keeps {paper.name} with {paper.selected.length - ids.length} remaining selections. Merging removes
        it and discards any unselected content.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={!ids.length} onClick={() => apply(moveSelections(papers, paper.id, to, ids, false), to)}>
          Move selected
        </Button>
        <Button
          variant="secondary"
          disabled={!ids.length}
          onClick={() => apply(moveSelections(papers, paper.id, to, ids, true), to)}
        >
          Merge into {target.name}
        </Button>
        <Button variant="danger-ghost" onClick={() => apply(others, to)}>
          Remove without moving
        </Button>
        <Button variant="ghost" onClick={close}>
          Cancel
        </Button>
      </div>
    </section>
  );
}
