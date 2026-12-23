-- The exam series a student sits a subject in ('June 2027'), chosen on the Subjects page.
-- When it is the series of src/lib/mocks/examDates.ts, the subject's papers take their real
-- dates and sessions from that table, locked, in place of the student's own. Null until the
-- student chooses, which leaves the hand-typed dates in student_subject_papers as they were.
alter table public.student_subjects
  add column if not exists exam_series text
    constraint student_subjects_exam_series_check check (exam_series is null or exam_series ~ '^June 20[0-9]{2}$');
