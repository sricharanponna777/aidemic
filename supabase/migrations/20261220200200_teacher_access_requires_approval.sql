-- ============================================================================
-- A teacher reads student data only while approved.
--
-- school_admin_set_teacher_status(id, 'rejected') is how a school admin rejects
-- or revokes a teacher, but the helpers and policies that open student data to
-- teachers never looked at verification_status: a revoked teacher kept reading
-- their former students' profiles, rosters, attempts and mastery, and could
-- still mint parent-link codes. A teacher who is not approved cannot have
-- students (join_class_by_invite_code requires an approved teacher), so this
-- changes nothing for a pending teacher. Teachers keep reading their own
-- classes and assignments, which hold no student data.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_teacher_of_class(p_class_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM classes
    JOIN teachers ON teachers.id = classes.teacher_id
    WHERE classes.id = p_class_id
      AND teachers.user_id = auth.uid()
      AND teachers.verification_status = 'approved'
  );
$function$;

CREATE OR REPLACE FUNCTION public.is_teacher_of_student(p_student_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM class_students
    JOIN classes ON classes.id = class_students.class_id
    JOIN teachers ON teachers.id = classes.teacher_id
    WHERE class_students.student_id = p_student_id
      AND class_students.status = 'active'
      AND teachers.user_id = auth.uid()
      AND teachers.verification_status = 'approved'
  );
$function$;

-- The two teacher policies that inline their own check instead of using the helpers.
DROP POLICY IF EXISTS "Teachers can view profiles of their students" ON public.user_profiles;
CREATE POLICY "Teachers can view profiles of their students"
  ON public.user_profiles FOR SELECT
  USING (EXISTS (
    SELECT 1
    FROM class_students
    JOIN classes ON classes.id = class_students.class_id
    JOIN teachers ON teachers.id = classes.teacher_id
    WHERE class_students.student_id = user_profiles.id
      AND teachers.user_id = auth.uid()
      AND teachers.verification_status = 'approved'
      AND class_students.status = 'active'
  ));

DROP POLICY IF EXISTS "Teachers can view attempts for their classes" ON public.assignment_attempts;
CREATE POLICY "Teachers can view attempts for their classes"
  ON public.assignment_attempts FOR SELECT
  USING (EXISTS (
    SELECT 1
    FROM assignments
    JOIN classes ON classes.id = assignments.class_id
    JOIN teachers ON teachers.id = classes.teacher_id
    WHERE assignments.id = assignment_attempts.assignment_id
      AND teachers.user_id = auth.uid()
      AND teachers.verification_status = 'approved'
  ));

-- class_leaderboard() shows real names to a class's teacher, and checked the teacher row
-- alone. Its teacher branch is now is_teacher_of_class(), the same test plus approval;
-- the rest of the function is unchanged from its live definition.
CREATE OR REPLACE FUNCTION public.class_leaderboard(p_class_id uuid, p_period text DEFAULT 'week'::text)
RETURNS TABLE(rank bigint, student_id uuid, display_name text, xp bigint, total_xp bigint, is_me boolean)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_week_start timestamptz := (date_trunc('week', NOW() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC');
BEGIN
  IF p_period NOT IN ('week', 'all_time') THEN
    RAISE EXCEPTION 'class_leaderboard: period must be week or all_time';
  END IF;

  IF NOT (
    -- Qualified throughout: student_id is also an OUT column of this function.
    EXISTS (SELECT 1 FROM class_students m
            WHERE m.class_id = p_class_id AND m.student_id = v_uid AND m.status = 'active')
    OR is_teacher_of_class(p_class_id)
  ) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT row_number() OVER (ORDER BY s.xp DESC, s.name) AS rank,
         s.student_id, s.name, s.xp, s.total_xp, s.student_id = v_uid
  FROM (
    SELECT cs.student_id,
           COALESCE(NULLIF(trim(p.full_name), ''),
                    NULLIF(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
                    p.username, 'Student') AS name,
           CASE WHEN p_period = 'all_time' THEN COALESCE(x.total_xp, 0)
                ELSE COALESCE((SELECT sum(e.xp) FROM xp_events e
                               WHERE e.user_id = cs.student_id AND e.created_at >= v_week_start), 0)
           END::bigint AS xp,
           COALESCE(x.total_xp, 0)::bigint AS total_xp
    FROM class_students cs
    LEFT JOIN user_profiles p ON p.id = cs.student_id
    LEFT JOIN user_xp x ON x.user_id = cs.student_id
    WHERE cs.class_id = p_class_id AND cs.status = 'active'
  ) s;
END;
$function$;
