-- A parent's link request no longer tells the parent whom it reached.
--
-- request_parent_link() returned the matched student's display name -- full name, else first
-- name, username or email -- the moment a parent typed a username or email, before the student
-- had agreed to anything. Anyone can sign up as a parent, so it looked up a child's real name,
-- or their email from a username. It now returns NULL in that column: the parent sees the
-- student's profile only once the student accepts, through is_parent_of_student(), which
-- requires an active link.
--
-- A parent still learns whether a student account matches what they typed ("No student
-- found..."): answering a typo as if it had worked would leave them waiting on a request that
-- went nowhere.
--
-- The return type is unchanged, so CREATE OR REPLACE keeps the function's grants, and the app
-- deployed before this migration keeps working: both of its screens show "Request sent to Your
-- child" when no name comes back.

CREATE OR REPLACE FUNCTION request_parent_link(p_identifier TEXT)
RETURNS TABLE(link_id UUID, student_id UUID, student_display_name TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_parent_id UUID := auth.uid();
  v_identifier TEXT := trim(p_identifier);
  v_student_id UUID;
  v_existing_status TEXT;
  v_link_id UUID;
BEGIN
  IF v_parent_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF v_identifier = '' THEN
    RAISE EXCEPTION 'No student found with that email or username';
  END IF;

  -- Username first: lower(username) is unique, so at most one match. Email only if none.
  SELECT id INTO v_student_id
  FROM user_profiles
  WHERE role = 'student' AND lower(username) = lower(v_identifier);

  IF v_student_id IS NULL THEN
    IF (SELECT count(*) FROM user_profiles WHERE role = 'student' AND lower(email) = lower(v_identifier)) > 1 THEN
      RAISE EXCEPTION 'Multiple accounts match that email — ask your child for their username instead';
    END IF;
    SELECT id INTO v_student_id
    FROM user_profiles
    WHERE role = 'student' AND lower(email) = lower(v_identifier);
  END IF;

  IF v_student_id IS NULL THEN
    RAISE EXCEPTION 'No student found with that email or username';
  END IF;
  IF v_student_id = v_parent_id THEN
    RAISE EXCEPTION 'You cannot link to your own account';
  END IF;

  -- The most recent row for this parent and student decides.
  SELECT status INTO v_existing_status FROM parent_links
  WHERE parent_links.student_id = v_student_id AND parent_links.parent_id = v_parent_id
  ORDER BY created_at DESC LIMIT 1;

  IF v_existing_status = 'active' THEN
    RAISE EXCEPTION 'You are already linked to this student';
  ELSIF v_existing_status = 'pending' THEN
    RAISE EXCEPTION 'A request is already pending for this student';
  END IF;
  -- Otherwise (revoked, or no row yet) a fresh row goes in, keeping revoked rows as an audit trail.

  BEGIN
    INSERT INTO parent_links (student_id, parent_id, invite_code, status, link_source, created_by)
    VALUES (v_student_id, v_parent_id, NULL, 'pending', 'parent', v_parent_id)
    RETURNING id INTO v_link_id;
  EXCEPTION WHEN unique_violation THEN
    -- Race: another request for this pair was just inserted.
    RAISE EXCEPTION 'A request is already pending for this student';
  END;

  -- No name: the parent learns who this is once the student accepts.
  RETURN QUERY SELECT v_link_id, v_student_id, NULL::TEXT;
END;
$$;
