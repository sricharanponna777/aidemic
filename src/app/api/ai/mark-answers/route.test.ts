import { describe, expect, it, vi } from 'vitest';
import { findSkippedQuestions, indexMarkedAnswers, markingGroups, mergeGroupReports, mergeMarkingReports, normalizePayload } from './route';
import { findMissingAnswers } from '@/lib/lowEffort';

// The route imports server-only modules at load time; none of them are touched
// by the pure helper under test.
vi.mock('@/lib/supabase-server', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/supabase-admin', () => ({ createAdminClient: vi.fn(), tryCreateAdminClient: vi.fn() }));

type Q = Parameters<typeof indexMarkedAnswers>[1][number];
type A = Parameters<typeof indexMarkedAnswers>[0][number];

const question = (questionType: Q['questionType']): Q =>
  ({ questionType, question: '', marks: 2, commandWord: '', isCalculation: false, options: [], correctOption: '',
     markScheme: [], modelAnswer: '', skillsAssessed: [], sourceTitle: '', sourceUrl: '',
     plotSpec: null, diagramSpec: null, diagramTemplate: null }) as Q;

const answer = (questionIndex: number, marksAwarded: number): A =>
  ({ questionIndex, marksAwarded, maxMarks: 2, band: '', feedback: '', strengths: [], improvements: [],
     weaknessTags: [], exemplarAnswer: '' }) as A;

// MCQ, plot and diagram questions are marked by code and stripped from the
// prompt, so the model sees indices with gaps in them.
const QUESTIONS = [question('mcq'), question('open'), question('mcq'), question('open')];

describe('indexMarkedAnswers', () => {
  it('uses the returned indices when they are the ones that were sent', () => {
    const map = indexMarkedAnswers([answer(1, 2), answer(3, 0)], QUESTIONS);

    expect(map.get(1)?.marksAwarded).toBe(2);
    expect(map.get(3)?.marksAwarded).toBe(0);
    expect(map.has(0)).toBe(false);
  });

  it('remaps positionally when the model renumbered from zero', () => {
    // The model returned 0 and 1 for what were questions 1 and 3. Trusting those
    // indices would mark the second written answer against an MCQ.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const map = indexMarkedAnswers([answer(0, 2), answer(1, 0)], QUESTIONS);

    expect(map.get(1)?.marksAwarded).toBe(2);
    expect(map.get(3)?.marksAwarded).toBe(0);
    expect(map.has(0)).toBe(false);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it('drops a surplus entry rather than mapping it onto a server-marked question', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const map = indexMarkedAnswers([answer(0, 2), answer(1, 1), answer(2, 2)], QUESTIONS);

    expect([...map.keys()].sort()).toEqual([1, 3]);
    warn.mockRestore();
  });

  it('returns nothing when the model returned nothing', () => {
    expect(indexMarkedAnswers([], QUESTIONS).size).toBe(0);
  });
});

const report = (markedAnswers: A[]) => ({ markedAnswers, summary: '', weaknessAnalysis: [], gradeBoostAdvice: [] });

describe('findSkippedQuestions', () => {
  it('flags an answered model-marked question with no entry', () => {
    const skipped = findSkippedQuestions(report([answer(1, 2)]), QUESTIONS, ['A', 'written', 'B', 'also written']);
    expect([...skipped]).toEqual([3]);
  });

  it('ignores blank answers and server-marked questions', () => {
    expect(findSkippedQuestions(report([answer(1, 2)]), QUESTIONS, ['', 'written', '', '  ']).size).toBe(0);
  });
});

describe('mergeMarkingReports', () => {
  it('fills only the retried questions and rewrites indices so they are trusted', () => {
    // The retry renumbered its single entry to 0; it must land on question 3.
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const merged = mergeMarkingReports(report([answer(1, 2)]), report([answer(0, 1)]), QUESTIONS, new Set([3]));
    warn.mockRestore();

    expect(merged.markedAnswers.map((a) => [a.questionIndex, a.marksAwarded])).toEqual([[1, 2], [3, 1]]);
    expect(findSkippedQuestions(merged, QUESTIONS, ['A', 'x', 'B', 'y']).size).toBe(0);
  });
});

// Ten questions, two of them MCQs (4 and 9), as in a typical practice set.
const TEN = Array.from({ length: 10 }, (_, i) => question(i % 5 === 4 ? 'mcq' : 'open'));
const ANSWERED = TEN.map((q) => (q.questionType === 'mcq' ? 'A' : 'written'));

describe('markingGroups', () => {
  it('splits only the model-marked questions, in order, into groups of at most four', () => {
    expect(markingGroups(TEN).map((group) => [...group])).toEqual([[0, 1, 2, 3], [5, 6, 7, 8]]);
    expect(markingGroups(QUESTIONS).map((group) => [...group])).toEqual([[1, 3]]);
    expect(markingGroups(Array.from({ length: 9 }, () => question('open'))).map((group) => group.size)).toEqual([3, 3, 3]);
  });
});

describe('mergeGroupReports', () => {
  const groups = markingGroups(TEN);

  it('resolves each group onto its own questions, even when a group renumbered from zero', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const merged = mergeGroupReports(
      [report([answer(0, 1), answer(1, 2), answer(2, 0), answer(3, 1)]), report([5, 6, 7, 8].map((i) => answer(i, 2)))],
      groups,
      TEN
    );
    warn.mockRestore();
    expect(merged.markedAnswers.map((a) => [a.questionIndex, a.marksAwarded])).toEqual([
      [0, 1], [1, 2], [2, 0], [3, 1], [5, 2], [6, 2], [7, 2], [8, 2],
    ]);
    expect(findSkippedQuestions(merged, TEN, ANSWERED).size).toBe(0);
  });

  it('leaves a failed group to the skipped-question retry', () => {
    const merged = mergeGroupReports([report([0, 1, 2, 3].map((i) => answer(i, 2))), null], groups, TEN);
    expect([...findSkippedQuestions(merged, TEN, ANSWERED)]).toEqual([5, 6, 7, 8]);
  });

  it('joins the summaries and keeps every group\'s first piece of advice', () => {
    const merged = mergeGroupReports(
      [
        { ...report([]), summary: 'Definitions were secure.', gradeBoostAdvice: ['Learn the equation.', 'Use units.', 'Practise six-markers.'] },
        { ...report([]), summary: 'Explanations lacked a linked reason.', gradeBoostAdvice: ['Link each point to the question.', 'Use units.'] },
      ],
      groups,
      TEN
    );
    expect(merged.summary).toBe('Definitions were secure. Explanations lacked a linked reason.');
    expect(merged.gradeBoostAdvice).toEqual(['Learn the equation.', 'Link each point to the question.', 'Use units.', 'Practise six-markers.']);
  });
});

describe('normalizePayload', () => {
  const open = { questionType: 'open', question: 'Explain osmosis.', marks: 2, markScheme: ['Water moves'] };
  const mcq = { questionType: 'mcq', question: 'Pick one.', marks: 1, options: ['Yes', 'No'], correctOption: 'A' };

  it('keeps every answer as sent, so a blank or low-effort one is refused rather than marked', () => {
    const payload = normalizePayload({
      questions: [open, open, mcq, open, open],
      answers: ['<p>idk</p>', 'Water moves across a membrane', 'A', 'asdfghjkl', '<p></p>'],
    } as Parameters<typeof normalizePayload>[0]);
    expect(payload.answers).toEqual(['idk', 'Water moves across a membrane', 'A', 'asdfghjkl', '']);
    expect(findMissingAnswers(payload.questions, payload.answers)).toEqual([0, 3, 4]);
  });
});
