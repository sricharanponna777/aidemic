'use client';

import Link from 'next/link';
import { useParams, usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  FileText,
  Loader2,
  Printer,
  ScanLine,
  Trash2,
} from 'lucide-react';
import { MarkdownContent } from '@/components/MarkdownContent';
import { MathAnswerEditor } from '@/components/MathAnswerEditor';
import { ListeningPlayer } from '@/components/ListeningPlayer';
import { ACCENTS, isLanguageSubject } from '@/lib/curriculum/languages';
import { buttonStyles } from '@/components/ui/button';
import { PageHero } from '@/components/ui/feedback';
import { fieldStyles } from '@/components/ui/field';
import { Chip, PanelHeading, QuestionNumber } from '@/components/ui/telemetry';
import { createClient } from '@/lib/supabase-client';
import { useAuth } from '@/hooks/useAuth';
import { downscaleToJpeg } from '@/lib/papers/downscale';
import { isPdf, pdfToJpegPages } from '@/lib/papers/pdfPages';
import { MAX_PAPER_PAGES, PAPER_SCANS_BUCKET, paperPath } from '@/lib/papers/constants';
import { countAnsweredEntries, LOW_CONFIDENCE } from '@/lib/papers/transcript';
import { timeAllowed } from '@/lib/mocks/model';
import { findMissingAnswers, missingAnswerMessage } from '@/lib/lowEffort';
import type { PaperTranscriptEntry, StudentSafePaper } from '@/types';
// GAMIFICATION PAUSED: import { announceXp } from '@/lib/gamification/client';

/**
 * One printed paper, through its whole life: print it, photograph what you
 * wrote, check what the AI read, then mark it.
 *
 * All three live on one page because they are one task separated by however
 * many days the paper spends on a desk -- and because keeping them together is
 * what lets `window.print()` work with no separate print route: everything that
 * is not the sheet itself is `print:hidden`.
 *
 * Rendered by two routes: a mock's sheet at /dashboard/mocks/paper/[paperId] and
 * any other paper at /dashboard/ai-questions/paper/[paperId] (`paperPath`). A
 * paper opened at the other one's URL is moved onto its own.
 */

const LETTERS = ['A', 'B', 'C', 'D'];

/** Tallest answer box, in mm. A 40-mark mock question at 8 mm a mark would be taller than
 *  A4 itself; the sheet already tells students to carry on on a separate page. */
const MAX_ANSWER_SPACE_MM = 240;

type Tone = 'info' | 'success' | 'error';

const toneStyles: Record<Tone, string> = {
  info: 'bg-info-muted text-info',
  success: 'bg-success-muted text-success',
  error: 'bg-danger-muted text-danger',
};

export function PrintedPaper() {
  const params = useParams<{ paperId: string }>();
  const paperId = params?.paperId ?? '';
  const router = useRouter();
  const pathname = usePathname();
  const inMocks = pathname.startsWith('/dashboard/mocks/');
  const { session } = useAuth();

  const [paper, setPaper] = useState<StudentSafePaper | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [status, setStatus] = useState<{ tone: Tone; text: string } | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isMarking, setIsMarking] = useState(false);
  const [transcript, setTranscript] = useState<PaperTranscriptEntry[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Same guard the typed practice flow has: nothing read means nothing to mark.
  // Marking anyway produces a real 0-of-N attempt that counts against the
  // student's predicted grade for good.
  const answeredCount = useMemo(() => countAnsweredEntries(transcript), [transcript]);

  // Fetches without touching state, so both the mount effect and the mutation
  // handlers can apply the result themselves.
  const fetchPaper = useCallback(async (): Promise<StudentSafePaper | null> => {
    if (!paperId) return null;
    const response = await fetch(`/api/papers/${paperId}`);
    if (!response.ok) return null;
    const body = await response.json();
    return (body.paper as StudentSafePaper) ?? null;
  }, [paperId]);

  const reload = useCallback(async () => {
    const next = await fetchPaper();
    if (next) setPaper(next);
    return next;
  }, [fetchPaper]);

  useEffect(() => {
    let cancelled = false;
    fetchPaper()
      .then((next) => {
        if (cancelled) return;
        // Stays on "Loading paper..." until the other route takes over.
        if (next && !!next.mockId !== inMocks) {
          router.replace(paperPath(next.id, !!next.mockId));
          return;
        }
        if (next) {
          setPaper(next);
          if (Array.isArray(next.transcript)) setTranscript(next.transcript);
        } else {
          setStatus({ tone: 'error', text: 'Could not load this paper.' });
        }
        setIsLoading(false);
      })
      .catch(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchPaper, inMocks, router]);

  const totalMarks = useMemo(
    () => (paper?.questions ?? []).reduce((sum, question) => sum + question.marks, 0),
    [paper]
  );

  const handleUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !paper || !session?.user?.id) return;

    // Index from the highest one already used, not from the count: deleting a
    // page from the middle leaves a gap, and counting would upsert straight
    // over a page the student still has.
    const nextIndex = paper.pages.reduce((highest, page) => Math.max(highest, page.pageIndex + 1), 0);
    const room = Math.min(MAX_PAPER_PAGES - paper.pages.length, MAX_PAPER_PAGES - nextIndex);
    if (room <= 0) {
      setStatus({ tone: 'error', text: `A paper can hold at most ${MAX_PAPER_PAGES} pages.` });
      return;
    }

    setIsUploading(true);
    setStatus({ tone: 'info', text: 'Preparing your pages...' });
    const supabase = createClient();

    try {
      // Expanded before anything is uploaded: one selected file is one page
      // only when it is a photo, and a PDF's page count is not knowable until
      // it has been opened. Doing it up front also means a PDF that overruns
      // the limit is refused before half of it is in the bucket.
      const blobs: Blob[] = [];
      const blankPages: number[] = [];
      for (const file of Array.from(files)) {
        if (!isPdf(file)) {
          blobs.push(await downscaleToJpeg(file));
          continue;
        }
        const rendered = await pdfToJpegPages(file, room - blobs.length);
        // Renumbered onto the paper: the student is told "page 3 is blank",
        // and page 3 of the paper is not page 3 of their second PDF.
        for (const pageNumber of rendered.blankPageNumbers) {
          blankPages.push(nextIndex + blobs.length + pageNumber);
        }
        blobs.push(...rendered.pages);
      }
      if (blobs.length > room) {
        throw new Error(`A paper can hold at most ${MAX_PAPER_PAGES} pages.`);
      }

      setStatus({ tone: 'info', text: 'Uploading your pages...' });
      for (let offset = 0; offset < blobs.length; offset += 1) {
        const blob = blobs[offset];
        const pageIndex = nextIndex + offset;
        const storagePath = `${session.user.id}/${paper.id}/${pageIndex}.jpg`;

        const { error: uploadError } = await supabase.storage
          .from(PAPER_SCANS_BUCKET)
          .upload(storagePath, blob, { contentType: 'image/jpeg', upsert: true });
        if (uploadError) throw new Error(uploadError.message);

        const response = await fetch(`/api/papers/${paper.id}/pages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ storagePath, pageIndex }),
        });
        if (!response.ok) {
          const body = await response.json();
          throw new Error(body.error || 'Could not attach the page.');
        }
      }

      setTranscript([]);
      await reload();
      setStatus(
        blankPages.length > 0
          ? {
              tone: 'error',
              text: `${blankPages.length === 1 ? 'Page' : 'Pages'} ${blankPages.join(', ')} came out blank. If ${
                blankPages.length === 1 ? 'it has' : 'they have'
              } writing on ${blankPages.length === 1 ? 'it' : 'them'}, delete and photograph instead.`,
            }
          : { tone: 'success', text: 'Pages uploaded. Read them next.' }
      );
    } catch (err) {
      // Pages attached before the failure are on the paper now. Without a reload the retry
      // indexed from the old list and upserted its photos over them.
      await reload().catch(() => null);
      setStatus({ tone: 'error', text: err instanceof Error ? err.message : 'Upload failed.' });
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemovePage = async (pageId: string) => {
    if (!paper) return;
    const response = await fetch(`/api/papers/${paper.id}/pages?pageId=${pageId}`, { method: 'DELETE' });
    if (!response.ok) {
      const body = await response.json();
      setStatus({ tone: 'error', text: body.error || 'Could not remove the page.' });
      return;
    }
    setTranscript([]);
    await reload();
  };

  const handleTranscribe = async () => {
    if (!paper) return;
    setIsTranscribing(true);
    setStatus({ tone: 'info', text: 'Reading your handwriting...' });

    try {
      const response = await fetch('/api/ai/transcribe-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paperId: paper.id }),
      });
      const body = await response.json();
      if (!response.ok) {
        setStatus({ tone: 'error', text: body.error || 'Could not read your pages.' });
        return;
      }
      setTranscript(body.transcript as PaperTranscriptEntry[]);
      await reload();
      setStatus({ tone: 'success', text: 'Check what was read, fix anything wrong, then mark it.' });
    } catch {
      setStatus({ tone: 'error', text: 'Could not read your pages.' });
    } finally {
      setIsTranscribing(false);
    }
  };

  const handleMark = async () => {
    if (!paper) return;
    if (answeredCount === 0) {
      setStatus({
        tone: 'error',
        text: 'Nothing was read from your pages, so there is nothing to mark yet.',
      });
      return;
    }
    const missing = findMissingAnswers(
      paper.questions,
      paper.questions.map((_, index) => transcript.find((entry) => entry.questionIndex === index)?.text ?? '')
    );
    if (missing.length > 0) {
      setStatus({ tone: 'error', text: missingAnswerMessage(missing) });
      return;
    }
    setIsMarking(true);
    setStatus({ tone: 'info', text: 'Marking your paper...' });

    try {
      const response = await fetch('/api/ai/mark-answers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paperId: paper.id, transcript }),
      });
      const body = await response.json();
      if (!response.ok) {
        setStatus({ tone: 'error', text: body.error || 'Marking failed.' });
        return;
      }
      // GAMIFICATION PAUSED: announceXp(body.xp);
      // A mock paper's result belongs with its mock's other papers. Otherwise the
      // marked attempt is a normal practice attempt from here on, so the existing
      // attempt view renders it -- there is no separate paper report.
      if (paper.mockId) {
        router.push(`/dashboard/mocks?mock=${paper.mockId}`);
      } else if (typeof body.attemptId === 'string' && body.attemptId) {
        router.push(`/dashboard/ai-questions/stats/${body.attemptId}`);
      } else {
        router.push('/dashboard/ai-questions/stats');
      }
    } catch {
      setStatus({ tone: 'error', text: 'Marking failed.' });
    } finally {
      setIsMarking(false);
    }
  };

  const handleDelete = async () => {
    if (!paper) return;
    const prompt = paper.mockId
      ? 'Delete this printed paper and the pages you uploaded? This cannot be undone. You can generate a new paper for this mock afterwards.'
      : 'Delete this paper and the pages you uploaded? This cannot be undone.';
    if (!window.confirm(prompt)) return;
    const response = await fetch(`/api/papers/${paper.id}`, { method: 'DELETE' });
    if (response.ok) router.push(paper.mockId ? `/dashboard/mocks?mock=${paper.mockId}` : '/dashboard/ai-questions');
    else setStatus({ tone: 'error', text: 'Could not delete the paper.' });
  };

  const updateTranscript = (questionIndex: number, text: string) => {
    setTranscript((prev) =>
      // Confidence is only earned by content: clearing a box has to put the
      // "Nothing found for this question" warning back, not hide it.
      prev.map((entry) =>
        entry.questionIndex === questionIndex ? { ...entry, text, confidence: text.trim() ? 1 : 0 } : entry
      )
    );
  };

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-content-muted">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading paper...
      </div>
    );
  }

  if (!paper) {
    return (
      <div className="space-y-4">
        <p className="text-content-muted">This paper could not be found.</p>
        <Link
          href={inMocks ? '/dashboard/mocks' : '/dashboard/ai-questions'}
          className={buttonStyles({ variant: 'secondary' })}
        >
          <ArrowLeft className="h-4 w-4" />
          {inMocks ? 'Back to Mocks' : 'Back to Smart Practice'}
        </Link>
      </div>
    );
  }

  const isMarked = paper.status === 'marked';
  const mockHref = paper.mockId ? `/dashboard/mocks?mock=${paper.mockId}` : '';

  return (
    <div className="space-y-6">
      {/* ── Controls ─────────────────────────────────────────────────────── */}
      <div className="print:hidden">
        <PageHero
          icon={FileText}
          eyebrow={`${mockHref ? 'Mocks' : 'Practice'} / Paper ${paper.paperCode}`}
          title={paper.topic}
          description={
            paper.durationMinutes
              ? `Print it and sit it in ${timeAllowed(paper.durationMinutes)}, writing your answers by hand. Then photograph the pages and upload them here to be marked.`
              : 'Print it, write your answers by hand, then photograph the pages and upload them here to be marked.'
          }
          backHref={mockHref || '/dashboard/ai-questions'}
          backLabel={mockHref ? 'Mocks' : 'Smart Practice'}
          actions={
            <>
              <Chip>● {paper.questions.length} questions</Chip>
              <Chip tone="success">{totalMarks} marks</Chip>
              {isMarked ? <Chip tone="success">Marked</Chip> : null}
            </>
          }
        >
          <div className="mt-5 flex flex-wrap gap-2 border-t border-subtle pt-4">
            <button type="button" onClick={() => window.print()} className={buttonStyles({ variant: 'primary' })}>
              <Printer className="h-4 w-4" />
              Print / Save as PDF
            </button>
            <button type="button" onClick={handleDelete} className={buttonStyles({ variant: 'danger-ghost' })}>
              <Trash2 className="h-4 w-4" />
              Delete
            </button>
          </div>
        </PageHero>
      </div>

      {status ? (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-field px-3.5 py-2.5 text-body print:hidden ${toneStyles[status.tone]}`}
        >
          {status.text}
        </div>
      ) : null}

      {isMarked ? (
        <div className="flex items-center gap-2 rounded-field bg-success-muted px-3.5 py-2.5 text-body text-success print:hidden">
          <CheckCircle2 className="h-4 w-4" />
          This paper has been marked.
          {mockHref ? (
            <Link href={mockHref} className="font-semibold underline">
              See the result in your mock
            </Link>
          ) : paper.attemptId ? (
            <Link href={`/dashboard/ai-questions/stats/${paper.attemptId}`} className="font-semibold underline">
              See the marks
            </Link>
          ) : null}
        </div>
      ) : null}

      {/* ── The printable sheet ──────────────────────────────────────────── */}
      <article className="rounded-card border border-subtle bg-surface p-6 print:rounded-none print:border-0 print:p-[14mm] print:shadow-none">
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
            Answer in the space under each question. If you need more room, carry on
            on a separate sheet and write <strong>{paper.paperCode}</strong> at the top of it.
            Photograph every page, in order, and upload them here.
          </p>
        </header>

        {paper.sourceMaterial ? (
          <section className="mt-5 border-b border-subtle pb-5">
            <h3 className="text-caption font-bold uppercase tracking-wide text-content-subtle">Source material</h3>
            <MarkdownContent className="mt-2 text-sm leading-7 text-content" content={paper.sourceMaterial} />
          </section>
        ) : null}

        <ol className="mt-5 space-y-6">
          {paper.questions.map((question, index) => (
            <li key={index} data-print-question className="border-b border-subtle pb-5 last:border-0">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 flex-1">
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
                  <MarkdownContent className="mt-1.5 text-content" content={question.question} />
                </div>
                <span className="shrink-0 text-caption font-semibold text-content-muted">
                  [{question.marks} {question.marks === 1 ? 'mark' : 'marks'}]
                </span>
              </div>

              {question.questionType === 'mcq' ? (
                <ul className="mt-3 space-y-2">
                  {question.options.map((option, optionIndex) => (
                    <li key={optionIndex} className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border border-strong text-caption font-bold text-content-muted">
                        {LETTERS[optionIndex]}
                      </span>
                      <MarkdownContent inline className="text-content" content={option} />
                    </li>
                  ))}
                </ul>
              ) : (
                <div
                  data-print-lines
                  className="mt-3 rounded border border-subtle"
                  style={{ height: `${Math.min(MAX_ANSWER_SPACE_MM, Math.max(24, question.marks * 8))}mm` }}
                />
              )}
            </li>
          ))}
        </ol>
      </article>

      {/* ── Upload ───────────────────────────────────────────────────────── */}
      {!isMarked ? (
        <section className="rounded-card border border-subtle bg-surface p-6 print:hidden">
          <PanelHeading icon={Camera}>Your written pages</PanelHeading>
          <p className="mt-1 text-caption text-content-subtle">
            Photograph each page in order, in good light, with the whole sheet in frame — or upload a PDF
            straight from a scanner app.
          </p>

          {paper.pages.length > 0 ? (
            <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {/* Labelled by position, not by pageIndex: deleting a page leaves a
                  gap in the indices, and the student counts their pages 1, 2, 3. */}
              {paper.pages.map((page, position) => (
                <li key={page.id} className="relative overflow-hidden rounded-card border border-subtle">
                  <Image
                    src={page.signedUrl}
                    alt={`Page ${position + 1}`}
                    width={300}
                    height={400}
                    unoptimized
                    className="h-40 w-full object-cover"
                  />
                  <span className="absolute left-2 top-2 rounded bg-black/60 px-1.5 py-0.5 font-mono text-caption font-semibold text-white">
                    {position + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemovePage(page.id)}
                    aria-label={`Remove page ${position + 1}`}
                    className="absolute right-2 top-2 rounded bg-black/60 p-1 text-white hover:bg-black/80"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          <div className="mt-4 flex flex-wrap items-center gap-3">
            {/* No `capture`: it opens the camera directly on Android rather
                than a picker, which would leave a scanner app's PDF -- the
                whole point of accepting one -- unreachable on a phone. The
                picker still offers the camera as a source. */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,application/pdf"
              multiple
              disabled={isUploading}
              onChange={(event) => handleUpload(event.target.files)}
              className="text-sm text-content-muted file:mr-3 file:rounded-control file:border-0 file:bg-accent file:px-4 file:py-2 file:text-sm file:font-semibold file:text-accent-fg"
            />
            {isUploading ? <Loader2 className="h-4 w-4 animate-spin text-content-subtle" /> : null}
          </div>

          {paper.pages.length > 0 ? (
            <button
              type="button"
              onClick={handleTranscribe}
              disabled={isTranscribing}
              className={`mt-4 ${buttonStyles({ variant: 'primary' })}`}
            >
              {isTranscribing ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4" />}
              {transcript.length > 0 ? 'Read the pages again' : 'Read my answers'}
            </button>
          ) : null}
        </section>
      ) : null}

      {/* ── Transcript review ────────────────────────────────────────────── */}
      {!isMarked && transcript.length > 0 ? (
        <section className="rounded-card border border-subtle bg-surface p-6 print:hidden">
          <PanelHeading icon={ScanLine}>Check what was read</PanelHeading>
          <p className="mt-1 text-caption text-content-subtle">
            This is what the AI read from your handwriting, not a mark. Fix anything it got
            wrong before marking — you are marked on the text below.
          </p>

          <ol className="mt-4 space-y-4">
            {transcript.map((entry) => {
              const question = paper.questions[entry.questionIndex];
              if (!question) return null;
              const uncertain = entry.confidence < LOW_CONFIDENCE;

              return (
                <li key={entry.questionIndex}>
                  <div className="flex items-center justify-between gap-3">
                    <QuestionNumber number={entry.questionIndex + 1} />
                    {uncertain ? (
                      <span className="inline-flex items-center gap-1 text-caption font-semibold text-warning">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        {entry.text ? 'Hard to read — check this' : 'Nothing found for this question'}
                      </span>
                    ) : null}
                  </div>
                  <MarkdownContent className="mt-1 text-sm text-content-muted" content={question.question} />
                  {question.questionType === 'mcq' ? (
                    <textarea
                      value={entry.text}
                      onChange={(event) => updateTranscript(entry.questionIndex, event.target.value)}
                      rows={1}
                      placeholder="Nothing was read for this question"
                      className={fieldStyles(`mt-2 ${uncertain ? 'border-warning!' : ''}`)}
                    />
                  ) : (
                    <MathAnswerEditor
                      className="mt-2"
                      label={null}
                      value={entry.text}
                      onChange={(value) => updateTranscript(entry.questionIndex, value)}
                      placeholder="Nothing was read for this question"
                      warning={uncertain}
                      characters={isLanguageSubject(paper.subject) ? ACCENTS[paper.subject] : undefined}
                    />
                  )}
                </li>
              );
            })}
          </ol>

          <button
            type="button"
            onClick={handleMark}
            disabled={isMarking || answeredCount === 0}
            className={`mt-5 ${buttonStyles({ variant: 'primary' })}`}
          >
            {isMarking ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            This is right — mark my paper
          </button>
          {answeredCount === 0 ? (
            <p className="mt-2 flex items-start gap-1.5 text-caption text-warning">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Nothing was read from your pages. Re-upload clearer photos, or type what you wrote into the
              boxes above — marking a blank paper would record it as a real score of zero.
            </p>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
