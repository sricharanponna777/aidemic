import type { ReactNode } from 'react';
import { Zap } from 'lucide-react';
import { ListeningPlayer } from '@/components/ListeningPlayer';
import { MarkdownContent } from '@/components/MarkdownContent';
import { QuestionNumber } from '@/components/ui/telemetry';
import { getSubjectLabel } from '@/lib/ai/subjects';
import { answerLineCount } from '@/lib/papers/constants';
import { timeAllowed } from '@/lib/mocks/model';
import type { StudentSafePaper, StudentSafePaperQuestion } from '@/types';

/**
 * The sheet itself: what comes out of the printer. A timed mock opens with an exam
 * front page; any other paper has a short heading instead. Page margins, the running
 * paper code and the page numbers are in the print section of globals.css.
 */

const LETTERS = ['A', 'B', 'C', 'D'];

/** Up to this many lines a question is kept on one page. A longer one may run over, as an
 *  essay does in a real paper; its first lines still stay with the question. */
const KEEP_TOGETHER_LINES = 16;
const LINES_WITH_QUESTION = 4;

export function PaperSheet({ paper }: { paper: StudentSafePaper }) {
  const isMock = !!paper.mockId;
  const totalMarks = paper.questions.reduce((sum, question) => sum + question.marks, 0);

  return (
    <article className="exam-sheet rounded-card border border-subtle bg-surface p-6 sm:p-10 print:rounded-none print:border-0 print:p-0">
      {/* Repeated in the margin of every page after the front one, so a loose page or a photo
          of one can be traced to its paper. Only a <style> can carry this paper's own code. */}
      <style>{`@media print { @page exam { @top-right { content: "Paper ${paper.paperCode}"; } } }`}</style>

      {isMock ? (
        <FrontPage paper={paper} totalMarks={totalMarks} />
      ) : (
        <header className="border-b border-strong pb-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-title text-content">{paper.topic}</h2>
            <span className="text-caption font-semibold text-content-muted">Paper {paper.paperCode}</span>
          </div>
          <p className="mt-1 text-caption text-content-muted">
            {paper.subject}
            {paper.specification ? ` · ${paper.specification}` : ''} · {totalMarks} marks
            {paper.durationMinutes ? ` · Time allowed: ${timeAllowed(paper.durationMinutes)}` : ''}
          </p>
          <p className="mt-3 text-caption text-content-subtle">
            Answer on the lines under each question. If you need more room, carry on
            on a separate sheet and write <strong>{paper.paperCode}</strong> at the top of it.
            Photograph every page, in order, and upload them here.
          </p>
        </header>
      )}

      {paper.sourceMaterial ? (
        <section
          className={`mt-8 border-b border-subtle pb-6 print:border-0 ${isMock ? 'print:mt-0 print:break-after-page' : ''}`}
        >
          <h3 className="text-caption font-bold uppercase tracking-wide text-content">Source material</h3>
          <MarkdownContent className="mt-3 text-[15px] leading-7 text-content" content={paper.sourceMaterial} />
        </section>
      ) : null}

      {isMock ? (
        <p className="mt-8 text-center text-[15px] font-bold text-content print:mt-0">Answer all the questions.</p>
      ) : null}

      <ol className="mt-6 space-y-10">
        {paper.questions.map((question, index) => (
          <Question key={index} question={question} index={index} paperId={paper.id} />
        ))}
      </ol>

      {isMock ? (
        <p className="mt-12 text-center text-[15px] font-bold tracking-wide text-content">END OF QUESTIONS</p>
      ) : null}
    </article>
  );
}

function Question({ question, index, paperId }: { question: StudentSafePaperQuestion; index: number; paperId: string }) {
  const lines = question.questionType === 'mcq' ? 0 : answerLineCount(question.marks);
  const linesWithQuestion = Math.min(lines, LINES_WITH_QUESTION);

  return (
    <li className={lines <= KEEP_TOGETHER_LINES ? 'break-inside-avoid' : undefined}>
      <div className="break-inside-avoid">
        <QuestionNumber number={index + 1} />
        {question.listening ? (
          <>
            {/* The sheet carries no audio: it says where to hear the recording. */}
            <p className="mt-1.5 text-caption font-semibold text-content-muted">
              Listening: play this question&apos;s recording on the paper&apos;s page
              {question.listening.plays ? `, ${question.listening.plays === 1 ? 'once' : question.listening.plays + ' times'} at most` : ''}.
            </p>
            <ListeningPlayer
              src={`/api/mocks/audio?sheet=${paperId}&q=${index}`}
              plays={question.listening.plays}
              countKey={`aidemic-listen-sheet:${paperId}:${index}`}
            />
          </>
        ) : null}
        <MarkdownContent className="mt-2 text-[15px] leading-6 text-content" content={question.question} />
        <p className="mt-2 text-right text-[15px] font-bold text-content">
          [{question.marks} {question.marks === 1 ? 'mark' : 'marks'}]
        </p>

        {question.questionType === 'mcq' ? (
          <ul className="mt-2 space-y-3">
            {question.options.map((option, optionIndex) => (
              <li key={optionIndex} className="flex items-start gap-3 text-[15px] leading-6 text-content">
                <span className="w-4 shrink-0 font-bold">{LETTERS[optionIndex]}</span>
                <span aria-hidden className="mt-0.5 h-5 w-5 shrink-0 border-[1.5px] border-content!" />
                <MarkdownContent inline content={option} />
              </li>
            ))}
          </ul>
        ) : (
          <AnswerLines count={linesWithQuestion} />
        )}
      </div>
      <AnswerLines count={lines - linesWithQuestion} />
    </li>
  );
}

function AnswerLines({ count }: { count: number }) {
  return Array.from({ length: count }, (_, line) => <div key={line} aria-hidden className="answer-line" />);
}

function FrontPage({ paper, totalMarks }: { paper: StudentSafePaper; totalMarks: number }) {
  const { questions, paperCode, durationMinutes } = paper;
  const nonCalculator = /non-calculator/i.test(paper.topic);
  const hasCalculation = questions.some((question) => question.isCalculation);
  const hasListening = questions.some((question) => question.listening);
  const hasMcq = questions.some((question) => question.questionType === 'mcq');
  // "Biology Mock 2 · Paper 1": the mock's title, then the paper's own name.
  const split = paper.topic.lastIndexOf(' · Paper ');
  const mockTitle = split > 0 ? paper.topic.slice(0, split) : '';
  const paperName = split > 0 ? paper.topic.slice(split + 3) : paper.topic;

  return (
    <section className="exam-front flex flex-col text-[13px] leading-5 text-content">
      <div className="flex items-center justify-between gap-4 border-b-4 border-accent! pb-4">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-control bg-gradient-to-br from-accent to-accent-2">
            <Zap className="h-6 w-6 fill-white text-white" />
          </span>
          <span className="font-sans text-[26px] font-bold leading-none">AIDemic</span>
        </div>
        <div className="text-right">
          <p className="text-[12px] leading-4 text-content-muted">Paper code</p>
          <p className="text-[20px] font-bold leading-6">{paperCode}</p>
        </div>
      </div>

      <div className="mt-5 border border-content! px-4 py-3">
        <p className="text-[13px]">Please write clearly in block capitals.</p>
        <div className="mt-2 grid gap-x-5 gap-y-2 sm:grid-cols-2 print:grid-cols-2">
          <WriteIn label="First name" />
          <WriteIn label="Last name" />
          <WriteIn label="Date" />
        </div>
      </div>

      <div className="mt-5">
        {mockTitle ? <p className="text-[15px] font-semibold text-content-muted">{mockTitle}</p> : null}
        <h2 className="mt-1 text-[32px] font-bold leading-tight">{getSubjectLabel(paper.subject)}</h2>
        <p className="mt-1 text-[19px] font-bold leading-snug">{paperName}</p>
        {paper.specification ? <p className="mt-1 text-[15px]">{paper.specification}</p> : null}
      </div>

      <dl className="mt-5 flex flex-wrap gap-x-10 gap-y-2 border-y border-content! py-2 text-[14px]">
        {durationMinutes ? <Fact label="Time allowed" value={timeAllowed(durationMinutes)} /> : null}
        <Fact label="Total marks" value={String(totalMarks)} />
        <Fact label="Questions" value={String(questions.length)} />
      </dl>

      <div className="mt-4 grid gap-x-10 gap-y-4 sm:grid-cols-2 print:grid-cols-2">
        <Notes title="Materials">
          <li>A black pen.</li>
          {hasCalculation ? <li>A pencil and a ruler.</li> : null}
          {nonCalculator ? (
            <li>You must <strong>not</strong> use a calculator.</li>
          ) : hasCalculation ? (
            <li>A calculator.</li>
          ) : null}
          {hasListening ? <li>A phone or computer, to play the recordings on this paper&apos;s AIDemic page.</li> : null}
        </Notes>
        <Notes title="Information">
          <li>The marks for each question are shown in brackets.</li>
          {paper.sourceMaterial ? <li>The source material is printed before Question 1.</li> : null}
          <li>This is a practice paper written by AIDemic, not an official exam board paper.</li>
        </Notes>
      </div>

      <div className="mt-4 space-y-4">
        <Notes title="Instructions">
          <li>Fill in the boxes at the top of this page.</li>
          <li>Answer <strong>all</strong> the questions. A paper with a question left blank cannot be marked.</li>
          <li>
            Write your answers on the lines under each question. If you need more room, use a separate sheet and
            write <strong>{paperCode}</strong> and the question number at the top of it.
          </li>
          {hasMcq ? (
            <li>
              For multiple-choice questions, put a cross in <strong>one</strong> box. If you change your mind,
              scribble that box out and put a cross in another.
            </li>
          ) : null}
          {hasCalculation ? <li>Show all your working in calculations.</li> : null}
          <li>Cross out any work you do not want to be marked.</li>
        </Notes>
        <Notes title="Advice">
          <li>Read each question carefully before you start to answer it.</li>
          {durationMinutes && totalMarks ? (
            <li>
              Use the marks to plan your time: you have about{' '}
              {timeAllowed(Math.max(1, Math.round((durationMinutes / totalMarks) * 10)))} for every 10 marks.
            </li>
          ) : null}
          <li>Check your answers if you have time at the end.</li>
        </Notes>
      </div>

      <p className="mt-5 border-t border-content! pt-3 text-[13px] leading-5 print:mt-auto">
        <strong>When you finish:</strong> photograph every page you have written on, in order, and upload the photos
        to this paper&apos;s page on AIDemic. Leave this front page out.
      </p>
    </section>
  );
}

function WriteIn({ label }: { label: string }) {
  return (
    <div className="flex items-end gap-3">
      <span className="w-20 shrink-0 text-[14px] leading-5">{label}</span>
      <span aria-hidden className="h-9 flex-1 border border-content!" />
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2">
      <dt>{label}:</dt>
      <dd className="font-bold">{value}</dd>
    </div>
  );
}

function Notes({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-[15px] font-bold">{title}</h3>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">{children}</ul>
    </div>
  );
}
