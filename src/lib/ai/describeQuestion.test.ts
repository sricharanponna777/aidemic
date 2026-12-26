import { describe, expect, it } from 'vitest';
import { courseFacts, describeQuestion, specificationCode } from './describeQuestion';
import { REAL_PAPERS } from '@/lib/mocks/realPapers';
import { coerceQuestionMetadata, withEditedMarks, withStatus } from '@/lib/questionMetadata';
import { coercePaperQuestions } from '@/lib/papers/paperQuestions';
import { toStudentSafePaperQuestion } from '@/lib/papers/studentSafePaper';
import type { PaperQuestion, QuestionMetadata } from '@/types';

const biology = courseFacts({ subject: 'biology', examBoard: 'aqa', examType: 'gcse', specification: 'AQA GCSE Biology - Higher' });
const calculation = { questionType: 'open', marks: 3, isCalculation: true };
const said = {
  topic: 'cell biology',
  specificationReference: '4.1.1.5',
  assessmentObjective: 'AO2 Application',
  skill: 'Mathematical calculation',
  difficulty: 'medium',
  requiredPractical: 'Microscopy',
};

describe('question metadata', () => {
  it('describes a question as its course, its topic and the model give it', () => {
    expect(describeQuestion(biology, calculation, said, { topic: 'Cell biology' })).toEqual({
      examBoard: 'AQA',
      specification: '8461',
      subject: 'Biology',
      tier: 'Higher',
      paper: 'Paper 1',
      topic: 'Cell biology',
      specificationReference: '4.1.1.5',
      assessmentObjective: 'AO2',
      skill: 'Mathematical calculation',
      questionType: 'Structured calculation',
      difficulty: 'Medium',
      estimatedMinutes: 3,
      requiredPractical: 'Microscopy',
      validationStatus: 'unreviewed',
    });
  });

  it('leaves out what the model did not give, or gave in no usable form', () => {
    const empty = describeQuestion(biology, { ...calculation, skillsAssessed: ['AO1 Knowledge'] }, {
      specificationReference: 'Cells section', requiredPractical: 'None', difficulty: 'tricky',
    }, { topic: 'Cell biology' });
    expect(empty).toMatchObject({ specificationReference: '', requiredPractical: '', difficulty: '', assessmentObjective: 'AO1' });
  });

  it('keeps a specification reference only where the course has that section', () => {
    const refOf = (course: typeof biology, specificationReference: string) =>
      describeQuestion(course, calculation, { specificationReference }).specificationReference;
    expect(refOf(biology, '4.1.1.99')).toBe('');
    // OCR A-Level Chemistry B's document has no usable numbering, so there is nothing to check against.
    const salters = courseFacts({ subject: 'chemistry', examBoard: 'ocr', examType: 'a-level', specification: 'OCR A-Level Chemistry B (Salters)' });
    expect(refOf(salters, 'EL(a)')).toBe('');
    expect(refOf(salters, '2.4')).toBe('2.4');
  });

  it('keeps a mixed set’s topics to the ones it was given', () => {
    const topics = ['Cell biology', 'Ecology'];
    expect(describeQuestion(biology, calculation, said, { topics }).topic).toBe('Cell biology');
    expect(describeQuestion(biology, calculation, { topic: 'Astronomy' }, { topics })).toMatchObject({ topic: '', paper: '' });
  });

  it('gives a course with no code or objectives its name and no objective', () => {
    const jee = courseFacts({ subject: 'physics', examBoard: 'nta', examType: 'jee-main', specification: 'JEE Main Physics' });
    expect(describeQuestion(jee, calculation, said)).toMatchObject({
      specification: 'JEE Main Physics', assessmentObjective: '', tier: '', paper: '', estimatedMinutes: 3,
    });
  });

  it('has a code for every course with real papers', () => {
    const codes = Object.keys(REAL_PAPERS).map((name) => [name, specificationCode(name)]);
    expect(codes.filter(([, code]) => !/^(\d{4}|\d[A-Z]{2}\d|[JH]\d{3})$/.test(code))).toEqual([]);
  });

  it('follows a teacher’s change of marks, and their approval', () => {
    const before = { questionType: 'open', marks: 3, metadata: describeQuestion(biology, { questionType: 'open', marks: 3 }, said) };
    const after = withEditedMarks({ ...before, marks: 6 }, before);
    expect(after.metadata).toMatchObject({ questionType: 'Extended response', estimatedMinutes: 6 });
    expect(withStatus(after, 'approved').metadata?.validationStatus).toBe('approved');
    // A question written before metadata stays as it was.
    const old: { marks: number; metadata?: QuestionMetadata } = { marks: 1 };
    expect(withStatus(old, 'approved')).toEqual({ marks: 1 });
    expect(coerceQuestionMetadata(undefined)).toBeUndefined();
  });

  it('is kept on a printed paper without the browser’s word for its status, and never shown on the sheet', () => {
    const metadata = { ...describeQuestion(biology, calculation, said, { topic: 'Cell biology' }), validationStatus: 'approved' };
    const [question] = coercePaperQuestions([{ questionType: 'open', question: 'Calculate the magnification.', marks: 3, markScheme: ['x'], metadata }]);
    expect(question.metadata).toEqual({ ...metadata, validationStatus: 'unreviewed' });
    expect(toStudentSafePaperQuestion(question as PaperQuestion)).not.toHaveProperty('metadata');
  });
});
