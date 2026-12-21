-- ============================================================================
-- Range checks on columns the browser writes directly.
--
-- These tables are written straight from the browser under RLS, which checks
-- whose row it is but not what goes in it: a 500% or -40% practice attempt, a
-- term that ends before it starts, a -5 minute study session and a year-5874897
-- exam date were all accepted, and they feed the dashboard averages, the
-- teacher analytics and the weekly parent digest.
--
-- Every existing row satisfies every check (counted on 2026-12-20), so each is
-- created validated.
-- ============================================================================

-- Spaced repetition. Learning steps are fractions of a day (1 and 10 minutes), but
-- interval_days was an INTEGER, and PostgREST refuses 0.0069 for an integer column
-- (22P02): every review that put a card on a learning step -- a new card graded
-- Again, Hard or Good, any lapsed card -- failed with a 500 and was never saved, so new
-- cards only ever advanced when graded Easy. double precision holds the JavaScript
-- value exactly, which the learning-to-graduated comparison depends on.
ALTER TABLE public.flashcards
  ALTER COLUMN interval_days TYPE double precision USING interval_days::double precision;

-- ease_factor is numeric(3,2) (max 9.99); the app's floor is 1.3 and
-- src/lib/spacedRepetition.ts now caps the top. 36500 days is its interval cap.
ALTER TABLE public.flashcards
  ADD CONSTRAINT flashcards_ease_factor_range CHECK (ease_factor BETWEEN 1.3 AND 9.99),
  ADD CONSTRAINT flashcards_interval_range CHECK (interval_days BETWEEN 0 AND 36500),
  ADD CONSTRAINT flashcards_counters_nonnegative CHECK (
    coalesce(repetition_count, 0) >= 0 AND coalesce(consecutive_correct, 0) >= 0
    AND coalesce(times_studied, 0) >= 0 AND coalesce(times_correct, 0) >= 0
  );

ALTER TABLE public.exam_practice_attempts
  ADD CONSTRAINT exam_practice_attempts_percentage_range CHECK (percentage BETWEEN 0 AND 100),
  ADD CONSTRAINT exam_practice_attempts_times_nonnegative CHECK (
    coalesce(duration_minutes, 0) >= 0 AND coalesce(time_taken_seconds, 0) >= 0
  );

ALTER TABLE public.study_sessions
  ADD CONSTRAINT study_sessions_counts_nonnegative CHECK (
    coalesce(duration_minutes, 0) >= 0 AND coalesce(cards_studied, 0) >= 0 AND coalesce(cards_correct, 0) >= 0
  ),
  ADD CONSTRAINT study_sessions_score_range CHECK (score_percentage BETWEEN 0 AND 100);

ALTER TABLE public.academic_terms
  ADD CONSTRAINT academic_terms_dates_ordered CHECK (end_date >= start_date);

-- A date JavaScript can show and a planner can count to.
ALTER TABLE public.student_subjects
  ADD CONSTRAINT student_subjects_exam_date_range CHECK (exam_date BETWEEN DATE '2000-01-01' AND DATE '2100-12-31');
ALTER TABLE public.student_subject_papers
  ADD CONSTRAINT student_subject_papers_exam_date_range CHECK (exam_date BETWEEN DATE '2000-01-01' AND DATE '2100-12-31');

ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_name_lengths CHECK (
    length(coalesce(first_name, '')) <= 100 AND length(coalesce(last_name, '')) <= 100 AND length(coalesce(full_name, '')) <= 201
  );

-- An assignment cannot be created, or moved, to a due date already past: every
-- student would see it overdue the moment it is published. One day of grace
-- covers a teacher whose calendar date differs from UTC's.
CREATE OR REPLACE FUNCTION public.reject_past_due_date()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.due_date IS NOT NULL
     AND NEW.due_date < date_trunc('day', now()) - interval '1 day'
     AND (TG_OP = 'INSERT' OR NEW.due_date IS DISTINCT FROM OLD.due_date) THEN
    RAISE EXCEPTION 'The due date is in the past.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.reject_past_due_date() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS assignments_reject_past_due ON public.assignments;
CREATE TRIGGER assignments_reject_past_due
  BEFORE INSERT OR UPDATE OF due_date ON public.assignments
  FOR EACH ROW EXECUTE FUNCTION public.reject_past_due_date();
