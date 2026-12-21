-- ============================================================================
-- Daily AI limits per route.
--
-- increment_ai_usage(p_daily_limit) kept ONE counter per user per day, but
-- every route compared it with its own limit (src/lib/ai/rateLimit.ts): after
-- any five AI calls of any kind -- five chat messages -- the five-a-day podcast
-- limit was already spent, and after fifteen the exam coach was too.
--
-- The new two-argument function counts per (user, day, route). The old
-- one-argument function and ai_request_counters are left exactly as they are,
-- because the app currently deployed still calls them; a later migration can
-- drop both once no deployment does.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.ai_route_usage (
  user_id       uuid    NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  usage_date    date    NOT NULL DEFAULT CURRENT_DATE,
  route         text    NOT NULL CHECK (route ~ '^[A-Za-z]{1,40}$'),
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  PRIMARY KEY (user_id, usage_date, route)
);

ALTER TABLE public.ai_route_usage ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own AI route usage" ON public.ai_route_usage;
CREATE POLICY "Users can view their own AI route usage"
  ON public.ai_route_usage FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.increment_ai_usage(p_daily_limit integer, p_route text)
RETURNS TABLE(allowed boolean, current_count integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user  uuid := auth.uid();
  v_count integer;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000';
  END IF;
  IF p_route IS NULL OR p_route !~ '^[A-Za-z]{1,40}$' THEN
    RAISE EXCEPTION 'Invalid AI route' USING ERRCODE = '22023';
  END IF;
  -- A missing or non-positive limit refuses rather than allowing everything.
  IF p_daily_limit IS NULL OR p_daily_limit < 1 THEN
    RETURN QUERY SELECT false, 0;
    RETURN;
  END IF;

  INSERT INTO ai_route_usage (user_id, usage_date, route, request_count)
  VALUES (v_user, CURRENT_DATE, p_route, 0)
  ON CONFLICT (user_id, usage_date, route) DO NOTHING;

  UPDATE ai_route_usage
     SET request_count = request_count + 1
   WHERE user_id = v_user
     AND usage_date = CURRENT_DATE
     AND route = p_route
     AND request_count < p_daily_limit
  RETURNING request_count INTO v_count;

  IF v_count IS NULL THEN
    SELECT request_count INTO v_count
      FROM ai_route_usage
     WHERE user_id = v_user AND usage_date = CURRENT_DATE AND route = p_route;
    RETURN QUERY SELECT false, coalesce(v_count, 0);
  ELSE
    RETURN QUERY SELECT true, v_count;
  END IF;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.increment_ai_usage(integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.increment_ai_usage(integer, text) TO authenticated;
