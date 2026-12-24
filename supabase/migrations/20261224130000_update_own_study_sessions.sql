-- A review session is now saved after every graded card, so leaving early keeps
-- it. That re-saves the student's own row, and study_sessions had INSERT and
-- SELECT policies only. src/lib/studySessionLog.ts is the one writer.
create policy "Users can update their own study sessions"
  on public.study_sessions for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
