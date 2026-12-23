'use client';

import { useEffect, useState } from 'react';
import { mutate } from 'swr';
import { GraduationCap, Pencil, Plus, Trash2 } from 'lucide-react';
import { buttonStyles } from '@/components/ui/button';
import { PageLoader } from '@/components/PageLoader';
import { Chip, Panel, PanelHeading, WorkspaceBody } from '@/components/ui/telemetry';
import { useAuth } from '@/hooks/useAuth';
import { createClient } from '@/lib/supabase-client';
import {
  buildSpecString,
  getExamBoardLabel,
  getExamTypeLabel,
  getPaperCount,
  getSavedSpecName,
  getSelectableSubjects,
  getSpecEntries,
  getSubjectLabel,
  getTierLabel,
  requiresTierSelection,
  type ExamBoard,
  type UserSubject,
  type SupportedSubject,
} from '@/lib/ai/subjectConfig';
import { COUNTRY_LABELS, type Country } from '@/lib/ai/countryConfig';
import { getQualificationConfig, getQualifications } from '@/lib/ai/qualifications';
import {
  mapStudentSubjectRow,
  resolveSpecificationId,
  STUDENT_SUBJECT_SELECT,
  type StudentSubjectRow,
} from '@/lib/ai/studentSubjects';
import { QualificationPicker } from '@/components/QualificationPicker';
import {
  gradeOptions,
  paperLabel,
  paperNumbers,
  SESSION_LABELS,
  type ExamSession,
  type SubjectPaper,
  type SubjectPaperRow,
} from '@/lib/examPapers';
import { EXAM_DATES, SERIES_OPTIONS, timetabledPapers } from '@/lib/mocks/examDates';

const paperDay = new Intl.DateTimeFormat('en', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

const selectClass =
  'rounded-lg border border-subtle px-3 py-2 text-sm outline-none focus:border-accent bg-surface text-content w-full';

const smallFieldClass =
  'rounded-md border border-subtle bg-surface px-2 py-1 font-sans text-xs normal-case tracking-normal text-content outline-none focus:border-accent';

const fieldLabelClass = 'font-mono text-[11px] uppercase tracking-[0.14em] text-content-subtle';

function GradeSelect({
  label,
  value,
  options,
  subjectLabel,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  subjectLabel: string;
  onChange: (value: string) => void;
}) {
  // A grade typed before the picker existed may not be on the ladder; keep it selectable.
  const choices = value && !options.includes(value) ? [value, ...options] : options;
  return (
    <label className={`flex items-center gap-1.5 ${fieldLabelClass}`}>
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={smallFieldClass}
        aria-label={`${label} for ${subjectLabel}`}
      >
        <option value="">—</option>
        {choices.map((grade) => (
          <option key={grade} value={grade}>
            {grade}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SubjectManager() {
  const { session, profile } = useAuth();
  const supabase = createClient();
  const [subjects, setSubjects] = useState<UserSubject[]>([]);
  // Grades and the exam series live on the student_subjects row itself (not in the joined
  // UserSubject shape), so we track them in a parallel map keyed by id. current_grade is the
  // student's current predicted grade.
  const [subjectMeta, setSubjectMeta] = useState<
    Record<string, { targetGrade: string; predictedGrade: string; sitting: string }>
  >({});
  // Exam dates are per paper (student_subject_papers), keyed by student_subjects.id.
  const [subjectPapers, setSubjectPapers] = useState<Record<string, SubjectPaper[]>>({});
  const [subjectsLoading, setSubjectsLoading] = useState(true);
  const [newQualId, setNewQualId] = useState('gcse');
  const [newSubject, setNewSubject] = useState<SupportedSubject>('biology');
  const [newBoard, setNewBoard] = useState<ExamBoard>('aqa');
  const [newSpecName, setNewSpecName] = useState('');
  const [newSpecTier, setNewSpecTier] = useState('');
  const [subjectSaving, setSubjectSaving] = useState(false);
  const [subjectError, setSubjectError] = useState('');
  // Editing changes a saved subject's board / specification / tier in place. Qualification
  // and subject are fixed: changing those is a different course, so it is remove + add.
  const [editing, setEditing] = useState<{ id: string; board: ExamBoard; specName: string; specTier: string } | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState('');

  const userCountry: Country = profile?.country ?? 'uk';
  const qualifications = getQualifications(userCountry);
  const effectiveQualId = qualifications.some((qual) => qual.id === newQualId)
    ? newQualId
    : qualifications[0]?.id ?? '';
  const qualConfig = getQualificationConfig(userCountry, effectiveQualId);
  const isComingSoon = qualConfig?.comingSoon ?? false;
  const newType = (qualConfig?.id ?? 'gcse') as UserSubject['exam_type'];
  const qualBoards = (qualConfig?.boards ?? ['aqa', 'edexcel', 'ocr']) as ExamBoard[];
  // UK English Language practice is AQA-only; elsewhere the qualification's own board wins.
  const boardOptions: ExamBoard[] =
    newSubject === 'english language' && qualBoards.includes('aqa') ? ['aqa'] : qualBoards;
  // A qualification whose board is also its awarding body (CBSE, CISCE, IB) has a single
  // option, so the picker is noise — select it and leave it out of the form.
  const effectiveBoard = boardOptions.includes(newBoard) ? newBoard : boardOptions[0];
  const selectableSubjects = getSelectableSubjects(effectiveBoard, newType);
  const effectiveSubject = selectableSubjects.includes(newSubject) ? newSubject : selectableSubjects[0];

  const pendingSubject: UserSubject = {
    id: 'new',
    subject: effectiveSubject,
    exam_board: effectiveBoard,
    exam_type: newType,
    spec_name: newSpecName,
    spec_tier: newSpecTier,
  };
  const specEntries = getSpecEntries(pendingSubject);
  const effectiveSpecName = specEntries.length === 1 ? specEntries[0].name : newSpecName;
  const selectedSpecEntry =
    specEntries.length === 1 ? specEntries[0] : specEntries.find((e) => e.name === newSpecName) ?? null;
  const tierRequired = requiresTierSelection(pendingSubject, effectiveSpecName);
  const selectedSpecLabel = buildSpecString(effectiveSpecName, newSpecTier, '');

  useEffect(() => {
    if (!session?.user?.id) return;
    let isMounted = true;

    const load = async () => {
      setSubjectsLoading(true);
      const { data, error } = await supabase
        .from('student_subjects')
        .select(STUDENT_SUBJECT_SELECT)
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: true });

      if (!isMounted) return;
      if (error) {
        console.error('Failed to load user subjects', error);
        setSubjectError('Could not load your saved subjects.');
      } else {
        setSubjects(((data as unknown as StudentSubjectRow[]) ?? []).map(mapStudentSubjectRow));
      }

      const [{ data: metaRows }, { data: paperRows }] = await Promise.all([
        supabase
          .from('student_subjects')
          .select('id, target_grade, current_grade, exam_series')
          .eq('user_id', session.user.id),
        supabase
          .from('student_subject_papers')
          .select('student_subject_id, paper_number, exam_date, session')
          .eq('user_id', session.user.id),
      ]);
      if (isMounted && metaRows) {
        const map: Record<string, { targetGrade: string; predictedGrade: string; sitting: string }> = {};
        for (const row of metaRows as {
          id: string;
          target_grade: string | null;
          current_grade: string | null;
          exam_series: string | null;
        }[]) {
          map[row.id] = {
            targetGrade: row.target_grade ?? '',
            predictedGrade: row.current_grade ?? '',
            sitting: row.exam_series ?? '',
          };
        }
        setSubjectMeta(map);
      }
      if (isMounted && paperRows) {
        const map: Record<string, SubjectPaper[]> = {};
        for (const row of paperRows as SubjectPaperRow[]) {
          (map[row.student_subject_id] ??= []).push({
            paperNumber: row.paper_number,
            examDate: row.exam_date,
            session: row.session,
          });
        }
        setSubjectPapers(map);
      }
      setSubjectsLoading(false);
    };

    void load();
    return () => {
      isMounted = false;
    };
  }, [session?.user?.id, supabase]);

  // The sidebar's "N active" count reads the shared SWR list (useUserSubjects), not this
  // component's own state, so a change here has to revalidate it or it waits for a reload.
  const refreshSubjectCount = () => {
    if (session?.user?.id) void mutate(['student-subjects', session.user.id]);
  };

  const handleAddSubject = async () => {
    if (!session?.user?.id) return;
    setSubjectError('');
    if (specEntries.length > 1 && !effectiveSpecName) {
      setSubjectError('Choose the specification for this subject.');
      return;
    }
    if (tierRequired && !newSpecTier) {
      const options = selectedSpecEntry?.tiers ?? [];
      setSubjectError(`Choose ${options.join(' or ')} for this subject.`);
      return;
    }
    // One specification per subject per qualification: a second board, spec or tier of
    // the same subject is refused. The same subject under another qualification (CBSE
    // Class 12 Physics alongside JEE Main Physics) is a different course and stays allowed.
    const duplicate = subjects.some((s) => s.subject === effectiveSubject && s.exam_type === newType);
    if (duplicate) {
      setSubjectError(
        `${getSubjectLabel(effectiveSubject)} is already in your list for ${qualConfig?.dbName ?? 'this qualification'}. Remove it first to switch board, specification or tier.`,
      );
      return;
    }

    setSubjectSaving(true);
    const specificationId = await resolveSpecificationId(supabase, {
      qualificationLabel: qualConfig?.dbName ?? '',
      boardLabel: getExamBoardLabel(effectiveBoard),
      subjectLabel: getSubjectLabel(effectiveSubject),
      specName: effectiveSpecName,
      specTier: newSpecTier || null,
    });

    if (!specificationId) {
      setSubjectError('Could not find that specification in the curriculum database.');
      setSubjectSaving(false);
      return;
    }

    const { data, error } = await supabase
      .from('student_subjects')
      .insert({ user_id: session.user.id, specification_id: specificationId })
      .select(STUDENT_SUBJECT_SELECT)
      .single();

    if (error) {
      setSubjectError(error.code === '23505' ? 'That subject is already in your list.' : 'Failed to save subject.');
    } else {
      setSubjects((prev) => [...prev, mapStudentSubjectRow(data as unknown as StudentSubjectRow)]);
      refreshSubjectCount();
      setNewSpecName('');
      setNewSpecTier('');
    }
    setSubjectSaving(false);
  };

  // Boards that offer this subject for this qualification, with the same English Language
  // rule as the add form.
  const boardsFor = (subject: UserSubject): ExamBoard[] => {
    const boards = (getQualificationConfig(userCountry, subject.exam_type)?.boards ?? []) as ExamBoard[];
    if (subject.subject === 'english language' && boards.includes('aqa')) return ['aqa'];
    return boards.filter((board) => getSelectableSubjects(board, subject.exam_type).includes(subject.subject));
  };

  const isEditable = (subject: UserSubject) => {
    const entries = getSpecEntries(subject);
    return boardsFor(subject).length > 1 || entries.length > 1 || entries.some((entry) => entry.tiers?.length);
  };

  const startEditing = (subject: UserSubject) => {
    setEditError('');
    setEditing({
      id: subject.id,
      board: subject.exam_board,
      specName: subject.spec_name ?? '',
      specTier: subject.spec_tier ?? '',
    });
  };

  const handleSaveEdit = async () => {
    if (!editing) return;
    const original = subjects.find((s) => s.id === editing.id);
    if (!original) return;
    setEditError('');

    const draft: UserSubject = { ...original, exam_board: editing.board, spec_name: editing.specName, spec_tier: editing.specTier };
    const entries = getSpecEntries(draft);
    const specName = entries.length === 1 ? entries[0].name : editing.specName;
    const entry = entries.find((e) => e.name === specName);
    if (!entry) {
      setEditError('Choose the specification for this subject.');
      return;
    }
    const specTier = entry.tiers?.length ? editing.specTier : '';
    if (requiresTierSelection(draft, specName) && !specTier) {
      setEditError(`Choose ${(entry.tiers ?? []).join(' or ')} for this subject.`);
      return;
    }
    if (
      editing.board === original.exam_board &&
      specName === (original.spec_name ?? '') &&
      specTier === (original.spec_tier ?? '')
    ) {
      setEditing(null);
      return;
    }

    setEditSaving(true);
    const specificationId = await resolveSpecificationId(supabase, {
      qualificationLabel: getExamTypeLabel(original.exam_type),
      boardLabel: getExamBoardLabel(editing.board),
      subjectLabel: getSubjectLabel(original.subject),
      specName,
      specTier: specTier || null,
    });
    if (!specificationId) {
      setEditError('Could not find that specification in the curriculum database.');
      setEditSaving(false);
      return;
    }

    // Same row, new specification: grades, paper dates and mock tests hang off the row id
    // and stay attached.
    const { data, error } = await supabase
      .from('student_subjects')
      .update({ specification_id: specificationId })
      .eq('id', original.id)
      .select(STUDENT_SUBJECT_SELECT)
      .single();

    if (error) {
      setEditError(error.code === '23505' ? 'That specification is already in your list.' : 'Failed to save changes.');
    } else {
      const updated = mapStudentSubjectRow(data as unknown as StudentSubjectRow);
      setSubjects((prev) => prev.map((s) => (s.id === original.id ? updated : s)));
      refreshSubjectCount();
      setEditing(null);
    }
    setEditSaving(false);
  };

  // These three writes used to ignore their result: an offline save or a refused delete
  // looked done until the next reload put the old value back.
  const handleRemoveSubject = async (id: string) => {
    setSubjectError('');
    const { error } = await supabase.from('student_subjects').delete().eq('id', id);
    if (error) {
      setSubjectError('Could not remove that subject. Please try again.');
      return;
    }
    setSubjects((prev) => prev.filter((s) => s.id !== id));
    refreshSubjectCount();
  };

  const handleGradeChange = async (id: string, field: 'targetGrade' | 'predictedGrade', value: string) => {
    setSubjectMeta((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
    const column = field === 'targetGrade' ? 'target_grade' : 'current_grade';
    const { error } = await supabase
      .from('student_subjects')
      .update({ [column]: value || null })
      .eq('id', id);
    if (error) setSubjectError('Could not save that grade. Please try again.');
  };

  // The series a subject is sat in. In the exam-date table's series, its papers show their
  // real dates, locked; the student's own saved dates are kept for any other choice.
  const handleSeriesChange = async (id: string, sitting: string) => {
    const before = subjectMeta[id]?.sitting ?? '';
    setSubjectMeta((prev) => ({ ...prev, [id]: { ...prev[id], sitting } }));
    const { error } = await supabase
      .from('student_subjects')
      .update({ exam_series: sitting || null })
      .eq('id', id);
    if (error) {
      setSubjectMeta((prev) => ({ ...prev, [id]: { ...prev[id], sitting: before } }));
      setSubjectError('Could not save that examination series. Please try again.');
    }
  };

  const handlePaperChange = async (
    subjectId: string,
    paperNumber: number,
    patch: Partial<Pick<SubjectPaper, 'examDate' | 'session'>>,
  ) => {
    if (!session?.user?.id) return;
    const existing = (subjectPapers[subjectId] ?? []).find((paper) => paper.paperNumber === paperNumber);
    const next: SubjectPaper = { paperNumber, examDate: null, session: null, ...existing, ...patch };
    setSubjectPapers((prev) => ({
      ...prev,
      [subjectId]: [...(prev[subjectId] ?? []).filter((paper) => paper.paperNumber !== paperNumber), next],
    }));
    const { error } = await supabase.from('student_subject_papers').upsert(
      {
        student_subject_id: subjectId,
        user_id: session.user.id,
        paper_number: paperNumber,
        exam_date: next.examDate || null,
        session: next.session,
      },
      { onConflict: 'student_subject_id,paper_number' },
    );
    if (error) setSubjectError('Could not save that exam date. Please try again.');
  };

  // Clears the downstream selections; the board and subject fall back to the first valid
  // option for the newly chosen qualification via effectiveBoard/effectiveSubject.
  const resetSubjectFields = () => {
    setNewSpecName('');
    setNewSpecTier('');
  };

  const addForm = (
    <>
      <PanelHeading icon={Plus}>Add a subject</PanelHeading>
      <Panel>
        {/* Country -> Qualification */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1.5">
            <span className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-content-subtle">Country</span>
            <div className="rounded-field border border-subtle bg-surface-sunken px-3.5 py-2">
              <span className="text-sm font-semibold text-content">{COUNTRY_LABELS[userCountry]}</span>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-content-subtle">Qualification</label>
            <QualificationPicker
              qualifications={qualifications}
              value={effectiveQualId}
              onChange={(id) => {
                setNewQualId(id);
                resetSubjectFields();
              }}
            />
          </div>
        </div>

        {/* Exam Board + Subject */}
        {!isComingSoon && (
          <div className="mt-3 grid grid-cols-1 gap-3">
            {boardOptions.length > 1 && (
              <div className="flex flex-col gap-1.5">
                <label className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-content-subtle">Exam Board</label>
                <select
                  value={effectiveBoard}
                  onChange={(event) => {
                    setNewBoard(event.target.value as ExamBoard);
                    setNewSpecName('');
                    setNewSpecTier('');
                  }}
                  className={selectClass}
                >
                  {boardOptions.map((board) => (
                    <option key={board} value={board}>
                      {getExamBoardLabel(board)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="flex flex-col gap-1.5">
              <label className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-content-subtle">Subject</label>
              <select
                value={effectiveSubject}
                onChange={(event) => {
                  setNewSubject(event.target.value as SupportedSubject);
                  setNewSpecName('');
                  setNewSpecTier('');
                }}
                className={selectClass}
              >
                {selectableSubjects.map((subject) => (
                  <option key={subject} value={subject}>
                    {getSubjectLabel(subject)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {isComingSoon ? (
          <p className="mt-3 rounded-field bg-warning-muted px-3.5 py-2.5 text-sm text-warning">
            {qualConfig?.label} support is coming soon — stay tuned.
          </p>
        ) : (
          <>
            {/* Specification + Tier + Add */}
            <div className="mt-3 grid grid-cols-1 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-content-subtle">Specification</label>
                {specEntries.length === 0 ? (
                  <div className="rounded-field border border-subtle bg-surface-sunken px-3.5 py-2 text-sm text-content-subtle">
                    No specification options available for this combination.
                  </div>
                ) : specEntries.length === 1 ? (
                  <div className="rounded-field border border-subtle bg-surface-sunken px-3.5 py-2 text-sm text-content">
                    {specEntries[0].name}
                  </div>
                ) : (
                  <select
                    value={newSpecName}
                    onChange={(event) => {
                      setNewSpecName(event.target.value);
                      setNewSpecTier('');
                    }}
                    className={selectClass}
                  >
                    <option value="">Select specification</option>
                    {specEntries.map((entry) => (
                      <option key={entry.name} value={entry.name}>
                        {entry.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
              {selectedSpecEntry?.tiers?.length ? (
                <div className="flex flex-col gap-1.5">
                  <label className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-content-subtle">
                    {getTierLabel(newType)}
                  </label>
                  <select
                    value={newSpecTier}
                    onChange={(event) => setNewSpecTier(event.target.value)}
                    className={selectClass}
                  >
                    <option value="">Select {getTierLabel(newType).toLowerCase()}</option>
                    {selectedSpecEntry.tiers.map((tier) => (
                      <option key={tier} value={tier}>
                        {tier}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={handleAddSubject}
                  disabled={subjectSaving || specEntries.length === 0}
                  className={buttonStyles({ variant: 'primary', className: 'w-full justify-center' })}
                >
                  <Plus className="h-4 w-4" />
                  {subjectSaving ? 'Adding...' : 'Add subject'}
                </button>
              </div>
            </div>

            {selectedSpecLabel ? (
              <p className="mt-2 font-mono text-[11px] text-content-subtle">
                AI generation will use {selectedSpecLabel}.
              </p>
            ) : null}
          </>
        )}
        {subjectError ? (
          <p className="mt-2 text-sm text-danger">{subjectError}</p>
        ) : null}
      </Panel>
      <p className="font-mono text-[11px] text-content-subtle">Paper dates feed the planner&apos;s countdown.</p>
    </>
  );

  return (
    <WorkspaceBody aside={addForm}>
      <section className="flex-1 p-5">
        <PanelHeading icon={GraduationCap} aside={<Chip>{subjects.length} saved</Chip>}>
          Your subjects
        </PanelHeading>
        <p className="mb-4 mt-1 text-[13px] text-content-subtle">
          Save the exact qualifications you study so AI content matches your course.
        </p>

        <div className="space-y-2">
          {subjectsLoading ? (
            <PageLoader text="Loading subjects..." />
          ) : subjects.length === 0 ? (
            <p className="rounded-lg border border-dashed border-subtle bg-surface-sunken p-4 text-sm text-content-muted">
              No subjects added yet.
            </p>
          ) : (
            subjects.map((subject) => {
              const subjectLabel = getSubjectLabel(subject.subject);
              const grades = gradeOptions(subject.exam_type, subject.spec_tier);
              const savedPapers = subjectPapers[subject.id] ?? [];
              const numbers = paperNumbers(getPaperCount(subject), savedPapers);
              const specName = getSavedSpecName(subject);
              const sitting = subjectMeta[subject.id]?.sitting ?? '';
              const timetabled = timetabledPapers(specName, sitting);
              return (
              <div
                key={subject.id}
                className="rounded-lg border border-subtle bg-surface px-4 py-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-content">
                      {getSubjectLabel(subject.subject)}
                      <span className="font-normal text-content-subtle"> &middot; {getExamTypeLabel(subject.exam_type)}</span>
                    </span>
                    <Chip>{getExamBoardLabel(subject.exam_board)}</Chip>
                    {buildSpecString(subject.spec_name ?? '', subject.spec_tier ?? '', '') ? (
                      <Chip tone="success">{buildSpecString(subject.spec_name ?? '', subject.spec_tier ?? '', '')}</Chip>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-3">
                    {isEditable(subject) && editing?.id !== subject.id ? (
                      <button
                        type="button"
                        onClick={() => startEditing(subject)}
                        className="text-content-subtle transition hover:text-accent"
                        aria-label={`Edit ${subjectLabel}`}
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => handleRemoveSubject(subject.id)}
                      className="text-content-subtle transition hover:text-danger"
                      aria-label="Remove subject"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {editing?.id === subject.id ? (() => {
                  const boards = boardsFor(subject);
                  const draft: UserSubject = { ...subject, exam_board: editing.board, spec_name: editing.specName, spec_tier: editing.specTier };
                  const entries = getSpecEntries(draft);
                  const entry = entries.length === 1 ? entries[0] : entries.find((e) => e.name === editing.specName);
                  return (
                    <div className="mt-2.5 flex flex-wrap items-end gap-3 rounded-md border border-subtle bg-surface-sunken p-3">
                      {boards.length > 1 ? (
                        <label className={`flex flex-col gap-1 ${fieldLabelClass}`}>
                          Exam board
                          <select
                            value={editing.board}
                            onChange={(e) =>
                              setEditing({ ...editing, board: e.target.value as ExamBoard, specName: '', specTier: '' })
                            }
                            className={smallFieldClass}
                          >
                            {boards.map((board) => (
                              <option key={board} value={board}>
                                {getExamBoardLabel(board)}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : null}
                      {entries.length > 1 ? (
                        <label className={`flex flex-col gap-1 ${fieldLabelClass}`}>
                          Specification
                          <select
                            value={editing.specName}
                            onChange={(e) => setEditing({ ...editing, specName: e.target.value, specTier: '' })}
                            className={smallFieldClass}
                          >
                            <option value="">Select specification</option>
                            {entries.map((e) => (
                              <option key={e.name} value={e.name}>
                                {e.name}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : null}
                      {entry?.tiers?.length ? (
                        <label className={`flex flex-col gap-1 ${fieldLabelClass}`}>
                          {getTierLabel(subject.exam_type)}
                          <select
                            value={editing.specTier}
                            onChange={(e) => setEditing({ ...editing, specTier: e.target.value })}
                            className={smallFieldClass}
                          >
                            <option value="">Select {getTierLabel(subject.exam_type).toLowerCase()}</option>
                            {entry.tiers.map((tier) => (
                              <option key={tier} value={tier}>
                                {tier}
                              </option>
                            ))}
                          </select>
                        </label>
                      ) : null}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSaveEdit}
                          disabled={editSaving || entries.length === 0}
                          className={buttonStyles({ variant: 'primary', size: 'sm' })}
                        >
                          {editSaving ? 'Saving...' : 'Save'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          disabled={editSaving}
                          className={buttonStyles({ variant: 'ghost', size: 'sm' })}
                        >
                          Cancel
                        </button>
                      </div>
                      {entries.length === 0 ? (
                        <p className="w-full text-sm text-content-subtle">No specification options for this board.</p>
                      ) : null}
                      {editError ? <p className="w-full text-sm text-danger">{editError}</p> : null}
                    </div>
                  );
                })() : null}
                <div className="mt-2.5 flex flex-wrap items-center gap-3">
                  <GradeSelect
                    label="Predicted grade"
                    value={subjectMeta[subject.id]?.predictedGrade ?? ''}
                    options={grades}
                    subjectLabel={subjectLabel}
                    onChange={(value) => handleGradeChange(subject.id, 'predictedGrade', value)}
                  />
                  <GradeSelect
                    label="Target grade"
                    value={subjectMeta[subject.id]?.targetGrade ?? ''}
                    options={grades}
                    subjectLabel={subjectLabel}
                    onChange={(value) => handleGradeChange(subject.id, 'targetGrade', value)}
                  />
                  {EXAM_DATES[specName] ? (
                    <label className={`flex items-center gap-1.5 ${fieldLabelClass}`}>
                      Examination series
                      <select
                        value={sitting}
                        onChange={(event) => handleSeriesChange(subject.id, event.target.value)}
                        className={smallFieldClass}
                        aria-label={`Examination series for ${subjectLabel}`}
                      >
                        <option value="">—</option>
                        {(sitting && !SERIES_OPTIONS.includes(sitting) ? [sitting, ...SERIES_OPTIONS] : SERIES_OPTIONS).map(
                          (series) => (
                            <option key={series} value={series}>
                              {series}
                            </option>
                          )
                        )}
                      </select>
                    </label>
                  ) : null}
                </div>
                <ul className="mt-2.5 space-y-2 border-t border-subtle pt-2.5">
                  {EXAM_DATES[specName] && !sitting ? (
                    <li className="text-xs text-content-subtle">
                      Choose its examination series: in {SERIES_OPTIONS[0]}, its papers take the real exam dates.
                    </li>
                  ) : null}
                  {numbers.map((paperNumber) => {
                    const paper = savedPapers.find((p) => p.paperNumber === paperNumber);
                    const name = paperLabel(paperNumber, numbers.length);
                    const real = timetabled?.find((p) => p.paperNumber === paperNumber);
                    if (real?.examDate)
                      return (
                        <li key={paperNumber} className="flex flex-wrap items-center gap-3">
                          <span className={`w-16 ${fieldLabelClass}`}>{name}</span>
                          <span className="text-xs text-content">
                            <span className="font-semibold">{paperDay.format(new Date(`${real.examDate}T00:00:00`))}</span>
                            {real.session ? ` · ${SESSION_LABELS[real.session]}` : ''}
                          </span>
                          <span className="text-xs text-content-subtle">Real exam date</span>
                        </li>
                      );
                    return (
                      <li key={paperNumber} className="flex flex-wrap items-center gap-3">
                        <span className={`w-16 ${fieldLabelClass}`}>{name}</span>
                        <input
                          type="date"
                          min="2000-01-01"
                          max="2100-12-31"
                          value={paper?.examDate ?? ''}
                          onChange={(e) => handlePaperChange(subject.id, paperNumber, { examDate: e.target.value || null })}
                          className={smallFieldClass}
                          aria-label={`${name} date for ${subjectLabel}`}
                        />
                        <div
                          role="group"
                          aria-label={`${name} session for ${subjectLabel}`}
                          className="inline-flex overflow-hidden rounded-md border border-subtle"
                        >
                          {(Object.keys(SESSION_LABELS) as ExamSession[]).map((value) => {
                            const active = paper?.session === value;
                            return (
                              <button
                                key={value}
                                type="button"
                                aria-pressed={active}
                                onClick={() =>
                                  handlePaperChange(subject.id, paperNumber, { session: active ? null : value })
                                }
                                className={`px-2.5 py-1 text-xs transition ${
                                  active
                                    ? 'bg-accent text-accent-fg'
                                    : 'bg-surface text-content-muted hover:bg-surface-sunken hover:text-content'
                                }`}
                              >
                                {SESSION_LABELS[value]}
                              </button>
                            );
                          })}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
              );
            })
          )}
        </div>
      </section>
    </WorkspaceBody>
  );
}
