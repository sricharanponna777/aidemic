-- ============================================================================
-- Guards on user-callable RPCs, rebuilt from their live definitions.
-- ============================================================================

-- 1. join_class_by_invite_code: an archived class takes no new students, and only
--    a student account joins as a student. A parent or teacher account that got
--    hold of a code was enrolled, and then saw classmates' real names in
--    class_leaderboard(). Re-joining after a teacher's removal is unchanged here:
--    whether removal should bar a student is an open product question.
CREATE OR REPLACE FUNCTION public.join_class_by_invite_code(p_invite_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id UUID := auth.uid();
  v_class_id UUID;
  v_class_status TEXT;
  v_teacher_verified BOOLEAN;
  v_school_approved BOOLEAN;
  v_domains TEXT[];
  v_email_domain TEXT;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM user_profiles WHERE id = v_user_id AND role = 'student') THEN
    RAISE EXCEPTION 'Only student accounts can join a class';
  END IF;

  SELECT c.id, c.status, (t.verification_status = 'approved'), (s.status = 'approved'), coalesce(s.domains, '{}')
    INTO v_class_id, v_class_status, v_teacher_verified, v_school_approved, v_domains
  FROM classes c
  JOIN teachers t ON t.id = c.teacher_id
  LEFT JOIN schools s ON s.id = t.school_id
  WHERE c.invite_code = upper(trim(p_invite_code));

  IF v_class_id IS NULL THEN
    RAISE EXCEPTION 'Invalid invite code';
  END IF;

  IF v_class_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'This class is no longer accepting students';
  END IF;

  IF NOT COALESCE(v_teacher_verified, false) OR NOT COALESCE(v_school_approved, false) THEN
    RAISE EXCEPTION 'This class is not open for joining yet';
  END IF;

  IF coalesce(array_length(v_domains, 1), 0) > 0 THEN
    SELECT lower(split_part(u.email, '@', 2)) INTO v_email_domain FROM auth.users u WHERE u.id = v_user_id;
    IF coalesce(v_email_domain, '') = '' OR NOT EXISTS (
      SELECT 1 FROM unnest(v_domains) d
      WHERE v_email_domain = d OR v_email_domain LIKE '%.' || like_escape(d) ESCAPE '\'
    ) THEN
      RAISE EXCEPTION 'School email required: this class only admits students with an address at %',
        (SELECT string_agg('@' || d, ' or ') FROM unnest(v_domains) d);
    END IF;
  END IF;

  INSERT INTO class_students (class_id, student_id, status)
  VALUES (v_class_id, v_user_id, 'active')
  ON CONFLICT (class_id, student_id) DO UPDATE SET status = 'active';

  RETURN v_class_id;
END;
$function$;

-- 2. Invite codes are matched as upper(trim(code)), so one saved any other way
--    (the class UPDATE policy lets a teacher write it) could never be joined.
CREATE OR REPLACE FUNCTION public.normalize_class_invite_code()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.invite_code := upper(btrim(NEW.invite_code));
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.normalize_class_invite_code() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS classes_normalize_invite_code ON public.classes;
CREATE TRIGGER classes_normalize_invite_code
  BEFORE INSERT OR UPDATE OF invite_code ON public.classes
  FOR EACH ROW EXECUTE FUNCTION public.normalize_class_invite_code();

-- 3. redeem_parent_invite_code: the code makes the caller a parent of the student,
--    with parent-level read access to everything about them, so only a parent
--    account may redeem it -- a student account could, and became a "parent" of a
--    classmate. Redeeming for a student you are already linked to was a raw
--    unique-violation error.
CREATE OR REPLACE FUNCTION public.redeem_parent_invite_code(p_invite_code text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_user_id UUID := auth.uid();
  v_link_id UUID;
  v_student_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM user_profiles WHERE id = v_user_id AND role = 'parent') THEN
    RAISE EXCEPTION 'Only parent accounts can use a parent invite code';
  END IF;

  SELECT id, student_id INTO v_link_id, v_student_id
  FROM parent_links
  WHERE invite_code = upper(trim(p_invite_code)) AND status = 'pending';

  IF v_link_id IS NULL THEN
    RAISE EXCEPTION 'Invalid invite code';
  END IF;

  IF v_student_id = v_user_id THEN
    RAISE EXCEPTION 'You cannot link to your own account';
  END IF;

  IF EXISTS (
    SELECT 1 FROM parent_links
    WHERE student_id = v_student_id AND parent_id = v_user_id AND status IN ('pending', 'active')
  ) THEN
    RAISE EXCEPTION 'You are already linked to this student';
  END IF;

  UPDATE parent_links SET parent_id = v_user_id, status = 'active' WHERE id = v_link_id;

  RETURN v_student_id;
END;
$function$;

-- 4. school_admin_set_teacher_status: NULL slipped past NOT IN and surfaced as a
--    raw not-null violation instead of the message every other bad value gets.
CREATE OR REPLACE FUNCTION public.school_admin_set_teacher_status(p_teacher_id uuid, p_status text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_school UUID := my_admin_school_id();
BEGIN
  IF v_school IS NULL THEN
    RAISE EXCEPTION 'Not a school admin';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('approved', 'rejected') THEN
    RAISE EXCEPTION 'Status must be approved or rejected';
  END IF;

  PERFORM 1 FROM teachers WHERE id = p_teacher_id AND school_id = v_school FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'That teacher is not at your school';
  END IF;

  PERFORM set_config('aidemic.privileged', 'on', true);
  UPDATE teachers SET verification_status = p_status WHERE id = p_teacher_id;
  PERFORM set_config('aidemic.privileged', 'off', true);
END;
$function$;
