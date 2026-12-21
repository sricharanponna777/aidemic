-- ============================================================================
-- Revoke EXECUTE that anonymous and signed-in callers never needed, and pin
-- search_path on the functions that run without one.
--
-- 1. trigger_weekly_parent_digest() is SECURITY DEFINER and reads the cron
--    secret itself before calling the digest Edge Function. Supabase grants
--    EXECUTE on every new public function to anon and authenticated, so
--    POST /rest/v1/rpc/trigger_weekly_parent_digest with the public anon key
--    emailed every linked parent -- repeatably -- once the digest was
--    configured. Only pg_cron (as postgres) may call it.
--
-- 2. Trigger functions are fired by Postgres without an EXECUTE check on the
--    caller, so revoking EXECUTE only closes the pointless /rest/v1/rpc door.
--
-- 3. increment_ai_usage(integer) stays callable by authenticated (the app
--    deployed before 20261220200300 still calls it); anon gets nothing from it.
--
-- 4. refresh_deck_card_count() and its trigger ran with the caller's
--    search_path. When Supabase Auth deletes a user (as supabase_auth_admin,
--    search_path = auth), the cascade deletes their flashcards, the trigger
--    fires, and "function refresh_deck_card_count(uuid) does not exist" aborts
--    the delete: no account that owns a flashcard could be deleted.
-- ============================================================================

REVOKE EXECUTE ON FUNCTION public.trigger_weekly_parent_digest() FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.guard_school_admin_role() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.guard_teacher_privileged_columns() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_parent_link_activated() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.notify_parent_link_requested() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.flashcards_sync_deck_count_trigger() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.freeze_published_assignments() FROM PUBLIC, anon, authenticated;

REVOKE EXECUTE ON FUNCTION public.increment_ai_usage(integer) FROM PUBLIC, anon;

ALTER FUNCTION public.refresh_deck_card_count(uuid) SET search_path = public;
ALTER FUNCTION public.flashcards_sync_deck_count_trigger() SET search_path = public;
ALTER FUNCTION public.set_updated_at_timestamp() SET search_path = public;
ALTER FUNCTION public.create_ai_flashcard_deck(jsonb) SET search_path = public;
ALTER FUNCTION public.freeze_published_assignments() SET search_path = public;
ALTER FUNCTION public.xp_streak_multiplier(integer) SET search_path = public;
