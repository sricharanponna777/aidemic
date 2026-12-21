-- ============================================================================
-- Objects committed in earlier migrations that never reached production
-- (found by comparing every migration's objects with the live catalog on
-- 2026-12-20). The role freeze from 20260724000000 is restored, corrected, in
-- 20261220200100.
-- ============================================================================

-- From 20260731000000: the welcome route claims a send with
-- `UPDATE ... WHERE welcome_email_sent_at IS NULL`. Without the column that
-- UPDATE fails, the route answers 500, and no welcome email has ever been sent.
-- The route is called once, right after sign-up, so existing users are not mailed.
ALTER TABLE public.user_profiles
  ADD COLUMN IF NOT EXISTS welcome_email_sent_at TIMESTAMPTZ;

-- From 20260722000000: the function is live (its latest body is from
-- 20260801010000) but the trigger that calls it is not, so no "link active"
-- email was ever sent. It sends nothing until app_config holds the function URL.
DROP TRIGGER IF EXISTS parent_link_activated_notify ON public.parent_links;
CREATE TRIGGER parent_link_activated_notify
  AFTER UPDATE ON public.parent_links
  FOR EACH ROW
  WHEN (NEW.status = 'active' AND OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION public.notify_parent_link_activated();
