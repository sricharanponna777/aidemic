-- ============================================================================
-- Write policies that checked WHO was writing but not WHAT they could change.
-- RLS cannot say "these columns are read-only", so the fix is column-level
-- grants, tighter WITH CHECKs, and BEFORE triggers where the new value must be
-- compared with the old one. Every change below is compatible with the app as
-- deployed: it only ever writes the columns that stay writable.
-- ============================================================================

-- 1. class_students: a teacher may change a roster row's status, nothing else.
--    The UPDATE policy only checked is_teacher_of_class(class_id), so a teacher
--    could rewrite student_id to any user's id and enrol them -- then read their
--    profile and mastery through the teacher policies.
REVOKE UPDATE ON public.class_students FROM anon, authenticated;
GRANT UPDATE (status) ON public.class_students TO authenticated;

-- 2. parent_links: the only write a student makes is revoking a link. The old
--    policy let them rewrite any column: point parent_id at any user with status
--    'pending' and read that user's whole profile, or flip a revoked link back
--    to 'active' without the parent's consent.
REVOKE UPDATE ON public.parent_links FROM anon, authenticated;
GRANT UPDATE (status) ON public.parent_links TO authenticated;

DROP POLICY IF EXISTS "Students can revoke their own parent links" ON public.parent_links;
CREATE POLICY "Students can revoke their own parent links"
  ON public.parent_links FOR UPDATE
  USING ((auth.uid() = student_id) AND (link_source = ANY (ARRAY['student'::text, 'parent'::text])))
  WITH CHECK ((auth.uid() = student_id) AND (link_source = ANY (ARRAY['student'::text, 'parent'::text])) AND status = 'revoked');

-- 3. assignments: the class must belong to the teacher writing the row. Both
--    policies checked teacher_id alone, so a teacher could publish into any
--    other teacher's class by naming its class_id.
DROP POLICY IF EXISTS "Teachers can create assignments for their classes" ON public.assignments;
CREATE POLICY "Teachers can create assignments for their classes"
  ON public.assignments FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM teachers
    JOIN classes ON classes.teacher_id = teachers.id
    WHERE teachers.id = assignments.teacher_id
      AND classes.id = assignments.class_id
      AND teachers.user_id = auth.uid()
  ));

DROP POLICY IF EXISTS "Teachers can update their own assignments" ON public.assignments;
CREATE POLICY "Teachers can update their own assignments"
  ON public.assignments FOR UPDATE
  USING (EXISTS (
    SELECT 1 FROM teachers WHERE teachers.id = assignments.teacher_id AND teachers.user_id = auth.uid()
  ))
  WITH CHECK (EXISTS (
    SELECT 1 FROM teachers
    JOIN classes ON classes.teacher_id = teachers.id
    WHERE teachers.id = assignments.teacher_id
      AND classes.id = assignments.class_id
      AND teachers.user_id = auth.uid()
  ));

-- 4. user_profiles.email mirrors the address Supabase Auth verified. It was
--    freely editable, and it is what school_admin_staff() shows a school admin
--    and what request_parent_link() matches a parent's search against.
CREATE OR REPLACE FUNCTION public.pin_user_profile_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_auth_email text;
BEGIN
  IF coalesce(auth.role(), '') = 'service_role' OR current_setting('aidemic.privileged', true) = 'on' THEN
    RETURN NEW;
  END IF;
  SELECT email INTO v_auth_email FROM auth.users WHERE id = NEW.id;
  IF TG_OP = 'INSERT' THEN
    NEW.email := coalesce(v_auth_email, NEW.email);
  ELSE
    NEW.email := coalesce(v_auth_email, OLD.email);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.pin_user_profile_email() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS user_profiles_pin_email ON public.user_profiles;
CREATE TRIGGER user_profiles_pin_email
  BEFORE INSERT OR UPDATE OF email ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.pin_user_profile_email();

-- 5. Usernames: the sign-up form's [A-Za-z0-9_]{3,20} becomes a rule, and
--    uniqueness ignores case. 'Alice' and 'alice' could both exist, and
--    request_parent_link() matches lower(username), so a parent's request went
--    to whichever row Postgres returned first. Every existing username conforms
--    (checked 2026-12-20), so both are created validated.
ALTER TABLE public.user_profiles
  ADD CONSTRAINT user_profiles_username_format CHECK (username IS NULL OR username ~ '^[A-Za-z0-9_]{3,20}$');
CREATE UNIQUE INDEX IF NOT EXISTS user_profiles_username_lower_key
  ON public.user_profiles (lower(username)) WHERE username IS NOT NULL;

-- 6. Re-instate the role freeze from 20260724000000, which never reached
--    production: any user could change their own role, so an adult could make
--    themselves a student and be ranked in minors' leagues. Unlike the original
--    it also honours aidemic.privileged, which grant_school_admin() and
--    revoke_school_admin() set when run from the SQL editor (where auth.role()
--    is NULL) -- the original would have refused them.
CREATE OR REPLACE FUNCTION public.prevent_user_profile_role_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role
     AND coalesce(auth.role(), '') <> 'service_role'
     AND coalesce(current_setting('aidemic.privileged', true), '') <> 'on' THEN
    RAISE EXCEPTION 'Changing your account role is not allowed.'
      USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.prevent_user_profile_role_change() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS user_profiles_freeze_role ON public.user_profiles;
CREATE TRIGGER user_profiles_freeze_role
  BEFORE UPDATE OF role ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.prevent_user_profile_role_change();
