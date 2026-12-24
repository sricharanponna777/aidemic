import { useState } from 'react';
import { Radar } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { fieldStyles } from '@/components/ui/field';
import { Chip, Panel, PanelHeading, WorkspaceBody } from '@/components/ui/telemetry';
import type { UserSubject } from '@/lib/ai/subjectConfig';
import {
  allocate,
  fixedMarkScheme,
  MAX_MINUTES,
  maxTotalMarks,
  MIN_MINUTES,
  shortTime,
  validMarks,
  validMinutes,
  type Paper,
  type Topic,
} from '@/lib/mocks/model';
import { DurationField } from './DurationField';
import { Syllabus } from './Syllabus';

/** Finishes a saved custom mock's paper that was created without topics, once it is that paper's turn. */
export function PaperTopics({
  initial,
  papers,
  topics,
  course,
  busy,
  save,
  back,
}: {
  initial: Paper;
  papers: Paper[];
  topics: Topic[];
  course: UserSubject;
  busy: boolean;
  save: (paper: Paper) => void;
  back: () => void;
}) {
  const [paper, setPaper] = useState(initial);
  const edit = (changes: Partial<Paper>) => setPaper({ ...paper, ...changes });
  const fixed = fixedMarkScheme(course, paper.selected);
  const slots = allocate(topics, paper, fixed);
  const maxMarks = maxTotalMarks(course);
  const timeOk = validMinutes(paper.minutes);
  const marksOk = validMarks(paper.totalMarks, course);
  return (
    <WorkspaceBody
      aside={
        <>
          <PanelHeading icon={Radar}>Paper overview</PanelHeading>
          <Panel className="space-y-3">
            <h2 className="break-words font-semibold">{paper.name}</h2>
            <div className="flex flex-wrap gap-2">
              {timeOk && <Chip>{shortTime(paper.minutes)}</Chip>}
              {marksOk && (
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
            <p className="text-sm text-content-muted">
              {slots.length
                ? 'Once you save, this paper can’t be changed.'
                : 'Choose the topics this paper should test.'}
            </p>
            <Button
              className="w-full"
              disabled={busy || !slots.length || !timeOk || !marksOk}
              onClick={() => save(paper)}
            >
              Save topics
            </Button>
            <Button className="w-full" variant="secondary" disabled={busy} onClick={back}>
              Back to papers
            </Button>
          </Panel>
        </>
      }
    >
      <fieldset className="min-w-0 space-y-5 p-5" disabled={busy}>
        <div className="grid grid-cols-2 gap-3 text-sm font-medium sm:grid-cols-[10rem_7rem]">
          <DurationField minutes={paper.minutes} onChange={(minutes) => edit({ minutes })} />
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
              aria-invalid={!marksOk}
              className={fieldStyles('mt-1')}
              onChange={(e) => edit({ totalMarks: Number(e.target.value) })}
            />
          </label>
        </div>
        {!timeOk && (
          <p role="alert" className="text-sm text-danger">
            Enter a time from {shortTime(MIN_MINUTES)} to {shortTime(MAX_MINUTES)}.
          </p>
        )}
        {!marksOk && (
          <p role="alert" className="text-sm text-danger">
            Enter a whole number from 1 to {maxMarks}.
          </p>
        )}
        <Syllabus
          topics={topics}
          papers={papers}
          paper={paper}
          fixed={fixed !== null}
          onChange={(selected) => edit({ selected })}
        />
      </fieldset>
    </WorkspaceBody>
  );
}
