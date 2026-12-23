import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Button, buttonStyles } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/feedback';
import { fieldStyles } from '@/components/ui/field';
import { MonoLabel } from '@/components/ui/telemetry';
import { getExamTypeLabel, getSavedSpecLabel, getSubjectLabel, type UserSubject } from '@/lib/ai/subjectConfig';
import { fullMockStatus } from '@/lib/mocks/realPapers';

/** A school's mock rounds. The round only names the mock: the final mock is a full mock (the
 *  real papers), and every other round is a custom mock whose topics the student picks next.
 *  A school's rounds have a date for every paper; a custom mock, done as extra practice, may
 *  not. `year` counts from the course's first school year. */
type Round = { id: string; label: string; hint: string; year?: number; full?: boolean; dated: boolean };
const ROUNDS: Round[] = [
  { id: 'mock-1', label: 'Mock 1', year: 0, hint: 'Partial syllabus', dated: true },
  { id: 'mock-2', label: 'Mock 2', year: 1, hint: 'School-defined syllabus', dated: true },
  { id: 'final', label: 'Final Mock', year: 1, hint: 'Final exam preparation', full: true, dated: true },
  { id: 'custom', label: 'Custom Mock', hint: 'Additional examination practice', dated: false },
];

/** The school year a two-year course starts in. Other courses' rounds carry no year. */
const FIRST_YEAR: Record<string, number> = { gcse: 10, 'a-level': 12 };

/** The first step of a new mock: which round and which subject. Each paper's date comes next,
 *  beside the paper. */
export function NewMock({
  subjects,
  isLoading,
  busy,
  next,
}: {
  subjects: UserSubject[];
  isLoading: boolean;
  busy: boolean;
  next: (subjectId: string, title: string, full: boolean, dated: boolean) => void;
}) {
  const [roundId, setRoundId] = useState(ROUNDS[0].id);
  const [subjectId, setSubjectId] = useState('');

  if (isLoading) return <p className="p-5 text-body text-content-subtle">Loading subjects…</p>;
  if (!subjects.length)
    return (
      <div className="p-5">
        <EmptyState
          title="Add a subject first"
          description="Your course determines which topics you can choose."
          action={
            <Link href="/dashboard/subjects" className={buttonStyles()}>
              Add subjects
            </Link>
          }
        />
      </div>
    );

  const course = subjects.find((s) => s.id === subjectId) ?? subjects[0];
  const round = ROUNDS.find((r) => r.id === roundId) ?? ROUNDS[0];
  const status = fullMockStatus(course);
  const noFull = status?.available
    ? ''
    : 'Not available for this course yet.' + (status ? ' ' + status.reason : '');
  const first = FIRST_YEAR[course.exam_type];
  const title = getSubjectLabel(course.subject) + ' — ' + round.label;
  const blocked = round.full ? noFull : '';

  return (
    <fieldset className="min-w-0" disabled={busy}>
      <div className="space-y-5 p-5">
        <fieldset>
          <legend className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-content-subtle">
            Mock round
          </legend>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">
            {ROUNDS.map((r) => {
              const selected = r.id === round.id;
              const unavailable = r.full ? noFull : '';
              return (
                <label
                  key={r.id}
                  className={`flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 transition has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 ${
                    selected ? 'border-accent bg-accent-muted' : 'border-subtle bg-surface hover:border-strong'
                  }`}
                >
                  <input
                    type="radio"
                    name="mock-round"
                    value={r.id}
                    checked={selected}
                    disabled={!!unavailable}
                    onChange={() => setRoundId(r.id)}
                    className="mt-0.5 size-4 shrink-0 accent-accent"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-content">{r.label}</span>
                    <span className="mt-1 block text-xs text-content-subtle">
                      {unavailable ||
                        (first !== undefined && r.year !== undefined ? `Year ${first + r.year} · ${r.hint}` : r.hint)}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <div className="border-t border-subtle pt-5">
          <label className="block sm:max-w-md">
            <MonoLabel className="mb-1">Subject</MonoLabel>
            <select value={course.id} onChange={(e) => setSubjectId(e.target.value)} className={fieldStyles()}>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {getSubjectLabel(s.subject)} · {getExamTypeLabel(s.exam_type)}
                </option>
              ))}
            </select>
            <span className="mt-1 block font-mono text-xs text-content-muted">{getSavedSpecLabel(course)}</span>
          </label>
        </div>
        <div className="rounded-lg border border-subtle bg-surface-sunken p-4">
          <MonoLabel>Mock name</MonoLabel>
          <p className="mt-1 break-words font-semibold text-content">{title}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-subtle p-4">
        <p className={`text-sm ${blocked ? 'text-warning' : 'text-content-muted'}`}>
          {blocked ||
            (round.full
              ? 'Next: choose the options you study. Topics, marks, timing and dates follow the real exams.'
              : round.dated
                ? 'Next: choose the topics, marks, time and date of each paper.'
                : 'Next: choose the topics, marks and time of each paper, and a date if it has one.')}
        </p>
        <Button disabled={!!blocked} onClick={() => next(course.id, title, !!round.full, round.dated)}>
          Continue
          <ArrowRight className="size-4" />
        </Button>
      </div>
    </fieldset>
  );
}
