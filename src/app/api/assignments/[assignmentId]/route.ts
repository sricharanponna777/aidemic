import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase-server';
import { getSessionUser } from '@/lib/sessionUser';
import { resolveDiagramSpec } from '@/lib/ai/diagramTemplate';
import { toStudentSafeDiagramSpec, toStudentSafePlotSpec } from '@/lib/assignments/studentSafeSpecs';
import type { DiagramSpec, DiagramTemplateSelection, PlotSpec } from '@/types';

type StoredQuestion = {
  questionType: 'open' | 'mcq' | 'plot' | 'diagram';
  question: string;
  marks: number;
  options: string[];
  correctOption: '' | 'A' | 'B' | 'C' | 'D';
  markScheme?: string[];
  modelAnswer?: string;
  plotSpec: PlotSpec | null;
  diagramSpec: DiagramSpec | null;
  diagramTemplate?: DiagramTemplateSelection | null;
};

// Strip every answer-bearing field before an in-progress attempt is sent to the
// browser: correctOption/markScheme/modelAnswer at the question level, and the
// answer keys buried inside plotSpec/diagramSpec (correctLabel, correctValues,
// correctOption, the endpoints of connections the student must draw, and the
// word bank's answer-ordered sequence). Previously only the first group was
// stripped, so every plot and diagram answer was readable in the network tab.
//
// A templated diagram is resolved here rather than in the browser. The client
// re-resolves so its geometry tracks the current template code; doing that
// server-side keeps the same guarantee while letting us withhold the template
// selection, which would otherwise regenerate the answers client-side.
function sanitizeQuestion(question: StoredQuestion, seed: string) {
  const resolvedDiagramSpec = question.diagramTemplate?.templateId
    ? resolveDiagramSpec(question.diagramSpec, question.diagramTemplate) ?? question.diagramSpec
    : question.diagramSpec;

  return {
    questionType: question.questionType,
    question: question.question,
    marks: question.marks,
    options: question.options,
    correctOption: '' as const,
    plotSpec: toStudentSafePlotSpec(question.plotSpec),
    diagramSpec: toStudentSafeDiagramSpec(resolvedDiagramSpec, seed),
    diagramTemplate: null,
  };
}

type Context = { params: Promise<{ assignmentId: string }> };

export async function GET(_request: Request, context: Context) {
  // Every other route answers an unexpected failure with JSON the page can show; this one
  // threw, and the page's res.json() then failed on Next's empty 500.
  try {
    return await loadAssignment(context);
  } catch (err) {
    console.error('[assignments] load failed', err);
    return NextResponse.json({ error: 'Could not load this assignment.' }, { status: 500 });
  }
}

async function loadAssignment({ params }: Context) {
  const { assignmentId } = await params;
  const supabase = await createClient();
  const { data: authData, error: authError } = await getSessionUser(supabase);
  if (authError || !authData.user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: assignmentRow, error: assignmentError } = await supabase
    .from('assignments')
    .select('id, title, description, questions_payload, source_material, class_id, allow_reattempts')
    .eq('id', assignmentId)
    .maybeSingle();
  if (assignmentError || !assignmentRow) {
    return NextResponse.json({ error: 'Assignment not found.' }, { status: 404 });
  }

  const { data: enrollment } = await supabase
    .from('class_students')
    .select('id')
    .eq('class_id', assignmentRow.class_id)
    .eq('student_id', authData.user.id)
    .eq('status', 'active')
    .maybeSingle();
  if (!enrollment) {
    return NextResponse.json({ error: 'You are not enrolled in this class.' }, { status: 403 });
  }

  const { data: attemptRow } = await supabase
    .from('assignment_attempts')
    .select('answers_payload, ai_feedback, status')
    .eq('assignment_id', assignmentId)
    .eq('student_id', authData.user.id)
    .maybeSingle();

  const isCompleted = attemptRow?.status === 'completed';
  const questions = ((assignmentRow.questions_payload as StoredQuestion[] | null) ?? []) as StoredQuestion[];

  // Review keeps correctOption and the full plot/diagram specs -- showing the right
  // answer is the point of it -- but never the mark scheme or the model answer.
  // Nothing student-facing renders those two, so on the completed path they were
  // pure leak: readable in the network tab, and still readable on a re-attempt.
  const toReviewQuestion = (question: StoredQuestion) => ({
    questionType: question.questionType,
    question: question.question,
    marks: question.marks,
    options: question.options,
    correctOption: question.correctOption,
    plotSpec: question.plotSpec,
    diagramSpec: question.diagramSpec,
    diagramTemplate: question.diagramTemplate,
  });

  return NextResponse.json({
    assignment: {
      id: assignmentRow.id,
      title: assignmentRow.title,
      description: assignmentRow.description,
      source_material: assignmentRow.source_material,
      questions_payload: isCompleted
        ? questions.map(toReviewQuestion)
        : questions.map((question, index) => sanitizeQuestion(question, `${assignmentId}:${index}`)),
      allow_reattempts: assignmentRow.allow_reattempts,
    },
    attempt: attemptRow ?? null,
  });
}
