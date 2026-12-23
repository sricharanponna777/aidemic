import { txt } from '@/lib/ai/text';
import type { PaperTranscriptEntry } from '@/types';

/** Below this the review UI flags the entry rather than letting it slide past. */
export const LOW_CONFIDENCE = 0.7;

// A handwritten English essay, about 2,000 words; marking reads the same length.
const MAX_ANSWER_CHARS = 12000;

/**
 * Coerce a transcript into a dense, in-order entry per question.
 *
 * Two things make this more than a cast. A vision model asked for twelve
 * answers routinely returns eleven -- a blank page reads as nothing to say --
 * and the marking route indexes `answers[i]` positionally, so a sparse array
 * would silently shift every answer after the gap onto the wrong question. And
 * the same transcript is re-coerced after the student edits it in the browser,
 * where the entries are plain untrusted input.
 *
 * Anything missing becomes an empty string, which the student must fill in
 * before the paper is marked: a visible gap in the review UI, whether the
 * question was left blank or its page failed to transcribe.
 */
export function coerceTranscript(raw: unknown, questionCount?: number): PaperTranscriptEntry[] {
  const byIndex = new Map<number, PaperTranscriptEntry>();

  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (!item || typeof item !== 'object') continue;
      const record = item as Record<string, unknown>;

      const rawIndex =
        typeof record.questionIndex === 'number' ? record.questionIndex : Number(record.questionIndex);
      if (!Number.isFinite(rawIndex)) continue;
      const questionIndex = Math.trunc(rawIndex);
      if (questionIndex < 0) continue;
      if (questionCount !== undefined && questionIndex >= questionCount) continue;
      // First entry wins: a model that answers question 3 twice has guessed,
      // and the later guess is not more trustworthy than the earlier one.
      if (byIndex.has(questionIndex)) continue;

      const rawConfidence =
        typeof record.confidence === 'number' ? record.confidence : Number(record.confidence);

      byIndex.set(questionIndex, {
        questionIndex,
        text: typeof record.text === 'string' ? txt(record.text, MAX_ANSWER_CHARS) : '',
        confidence: Number.isFinite(rawConfidence) ? Math.min(1, Math.max(0, rawConfidence)) : 0,
      });
    }
  }

  const length = questionCount ?? (byIndex.size === 0 ? 0 : Math.max(...byIndex.keys()) + 1);

  return Array.from({ length }, (_unused, questionIndex) =>
    byIndex.get(questionIndex) ?? { questionIndex, text: '', confidence: 0 }
  );
}

/**
 * How many questions have something written against them.
 *
 * Zero means the transcriber read nothing at all -- a blank sheet, an unreadable
 * photo, a PDF whose pages rendered white. Marking that produces a real 0-of-N
 * attempt row, which is indistinguishable from a student who sat the paper and
 * scored nothing, and it drags their predicted grade down for good. Both the
 * review screen and the marking route refuse on this.
 */
export function countAnsweredEntries(transcript: PaperTranscriptEntry[]): number {
  return transcript.filter((entry) => entry.text.trim().length > 0).length;
}

/** The positional `answers` array the marking route expects. */
export function transcriptToAnswers(transcript: PaperTranscriptEntry[], questionCount: number): string[] {
  const dense = coerceTranscript(transcript, questionCount);
  return dense.map((entry) => entry.text);
}
