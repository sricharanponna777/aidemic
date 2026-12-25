'use client';

import { useMemo, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { buttonStyles } from '@/components/ui/button';
import { Chip } from '@/components/ui/telemetry';
import { addMonths, monthGrid } from '@/lib/monthGrid';

/** A dated exam paper, or a mock's when it has a link. `other` marks one from the full timetable that the student
 *  has no date of their own for. List the student's own first: a cell names only the first few. */
export type CalendarEvent = {
  key: string;
  date: string;
  label: string;
  detail: string | null;
  mockHref: string | null;
  other?: boolean;
};

const eventKind = (e: CalendarEvent) =>
  e.mockHref
    ? { chip: 'Mock', tone: 'warning' as const, cell: 'bg-warning-muted text-warning' }
    : e.other
      ? { chip: 'Timetable', tone: 'neutral' as const, cell: 'bg-surface-sunken text-content-muted' }
      : { chip: 'Exam', tone: 'danger' as const, cell: 'bg-danger-muted text-danger' };

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Exams named in a day's cell before the rest become "+N more". */
const MAX_NAMED = 2;

const monthFormat = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const localDate = (iso: string) => new Date(`${iso}T00:00:00`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const byDate = <T,>(rows: T[], date: (row: T) => string) => {
  const map = new Map<string, T[]>();
  for (const row of rows) map.set(date(row), [...(map.get(date(row)) ?? []), row]);
  return map;
};

/** A month of exams, mocks and revision sessions; the chosen day is listed underneath.
 *  `children` renders one session, as an `<li>`. */
export function PlanCalendar<S extends { id: string; planned_date: string }>({
  events,
  sessions,
  children,
}: {
  events: CalendarEvent[];
  sessions: S[];
  children: (session: S) => ReactNode;
}) {
  const today = new Date().toLocaleDateString('en-CA');
  const [selected, setSelected] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));

  const eventsByDate = useMemo(() => byDate(events, (e) => e.date), [events]);
  const sessionsByDate = useMemo(() => byDate(sessions, (s) => s.planned_date), [sessions]);

  // Only today onwards is loaded, so months before this one would always be empty.
  const firstMonth = today.slice(0, 7);
  const lastMonth = [firstMonth, ...events.map((e) => e.date.slice(0, 7)), ...sessions.map((s) => s.planned_date.slice(0, 7))]
    .sort()
    .at(-1)!;

  const dayEvents = eventsByDate.get(selected) ?? [];
  const daySessions = sessionsByDate.get(selected) ?? [];

  const renderEvent = (e: CalendarEvent) => (
    <li key={e.key} className="flex flex-wrap items-center gap-2 px-4 py-3">
      <Chip tone={eventKind(e).tone}>{eventKind(e).chip}</Chip>
      {e.mockHref ? (
        <Link href={e.mockHref} className="text-body font-semibold text-content hover:text-accent">
          {e.label}
        </Link>
      ) : (
        <span className="text-body font-semibold text-content">{e.label}</span>
      )}
      {e.detail && <span className="font-mono text-xs text-content-subtle">{e.detail}</span>}
    </li>
  );

  return (
    <section className="flex-1 space-y-4 p-5" aria-label="Revision calendar">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-content" aria-live="polite">
          {monthFormat.format(localDate(`${month}-01`))}
        </h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className={buttonStyles({ variant: 'secondary' })}
            onClick={() => {
              setMonth(firstMonth);
              setSelected(today);
            }}
          >
            Today
          </button>
          <button
            type="button"
            className={buttonStyles({ variant: 'secondary' })}
            onClick={() => setMonth(addMonths(month, -1))}
            disabled={month <= firstMonth}
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={buttonStyles({ variant: 'secondary' })}
            onClick={() => setMonth(addMonths(month, 1))}
            disabled={month >= lastMonth}
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div>
        <div className="grid grid-cols-7 gap-1 pb-1" aria-hidden="true">
          {WEEKDAYS.map((day) => (
            <span key={day} className="text-center font-mono text-[11px] font-medium uppercase text-content-subtle">
              {day}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {monthGrid(month).map((date, i) => {
            if (!date) return <span key={`pad-${i}`} />;
            const exams = eventsByDate.get(date) ?? [];
            const count = sessionsByDate.get(date)?.length ?? 0;
            const others = exams.filter((e) => e.other).length;
            const summary = [
              dayFormat.format(localDate(date)),
              ...exams.filter((e) => !e.other).map((e) => (e.mockHref ? `mock: ${e.label}` : `exam: ${e.label}`)),
              ...(others ? [`${plural(others, 'other exam')} in the timetable`] : []),
              ...(count ? [plural(count, 'revision session')] : []),
            ].join(', ');
            return (
              <button
                key={date}
                type="button"
                onClick={() => setSelected(date)}
                aria-label={summary}
                aria-pressed={date === selected}
                aria-current={date === today ? 'date' : undefined}
                className={`flex min-h-14 min-w-0 flex-col gap-1 rounded-lg border p-1 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:min-h-24 sm:p-1.5 ${
                  date === selected ? 'border-accent bg-accent-muted' : 'border-subtle bg-surface hover:border-strong'
                } ${date < today ? 'opacity-50' : ''}`}
              >
                <span
                  className={`flex h-6 min-w-6 items-center justify-center self-start rounded-full px-1 text-xs font-semibold ${
                    date === today ? 'bg-accent text-accent-fg' : 'text-content'
                  }`}
                >
                  {Number(date.slice(8))}
                </span>

                {/* A phone's cells are too narrow for names, so they get a dot for each kind. */}
                <span className="flex gap-1 px-1 sm:hidden">
                  {exams.some((e) => !e.mockHref && !e.other) && <span className="h-1.5 w-1.5 rounded-full bg-danger" />}
                  {exams.some((e) => e.mockHref) && <span className="h-1.5 w-1.5 rounded-full bg-warning" />}
                  {others > 0 && <span className="h-1.5 w-1.5 rounded-full bg-content-subtle" />}
                  {count > 0 && <span className="h-1.5 w-1.5 rounded-full bg-info" />}
                </span>

                {exams.slice(0, MAX_NAMED).map((e) => (
                  <span
                    key={e.key}
                    title={e.label}
                    className={`w-full truncate rounded px-1 py-0.5 text-[11px] font-medium max-sm:hidden ${eventKind(e).cell}`}
                  >
                    {e.label}
                  </span>
                ))}
                {exams.length > MAX_NAMED && (
                  <span className="px-1 text-[11px] text-content-subtle max-sm:hidden">+{exams.length - MAX_NAMED} more</span>
                )}
                {count > 0 && (
                  <span className="w-full truncate rounded bg-info-muted px-1 py-0.5 text-[11px] font-medium text-info max-sm:hidden">
                    {plural(count, 'session')}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-content-muted">
        {[
          ['bg-danger', 'Your exams'],
          ['bg-warning', 'Mock'],
          ['bg-content-subtle', 'Rest of the timetable'],
          ['bg-info', 'Revision sessions'],
        ].map(([dot, label]) => (
          <span key={label} className="flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${dot}`} />
            {label}
          </span>
        ))}
      </div>

      <div className="rounded-lg border border-subtle bg-surface">
        <h3 className="border-b border-subtle px-4 py-2.5 text-sm font-semibold text-content">
          {dayFormat.format(localDate(selected))}
        </h3>
        {dayEvents.length + daySessions.length === 0 ? (
          <p className="px-4 py-3 text-[13px] text-content-subtle">Nothing on this day.</p>
        ) : (
          <ul className="divide-y divide-subtle">
            {dayEvents.filter((e) => !e.other).map(renderEvent)}
            {daySessions.map(children)}
            {dayEvents.filter((e) => e.other).map(renderEvent)}
          </ul>
        )}
      </div>
    </section>
  );
}
