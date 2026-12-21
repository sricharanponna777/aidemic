-- ============================================================================
-- Mock papers sat on paper, and full mocks.
--
-- A timed mock paper can now be printed and sat by hand instead of on screen.
-- The printed copy is an ordinary printed_papers row -- the same print ->
-- photograph -> transcribe -> mark arc as a practice paper -- created by the
-- server from the mock's stored questions, so the answer key never travels
-- through the browser on the way.
--
--   timed_mock_id     links the sheet back to its mock, for the page's back
--                     link. SET NULL: deleting the mock leaves the student's
--                     printout, and any pages they uploaded, markable.
--   attempt_mode      how marking records the attempt. Server-set when the row
--                     is created; mark-answers reads it from here and never
--                     from the request, so a practice paper cannot be passed
--                     off as a mock or the reverse.
--   duration_minutes  the time allowed, printed on the sheet and recorded on
--                     the attempt. The app runs no clock for a paper sitting.
--
-- timed_mocks.kind separates a full mock -- every real paper of the course,
-- with its topics, marks and time fixed by src/lib/mocks/realPapers.ts and
-- built by the server -- from a custom one the student designs. A full mock's
-- papers never change after it is created.
--
-- Both tables stay service-role only (RLS on, no policies / grants revoked),
-- so no policy changes.
-- ============================================================================

set local lock_timeout = '3s';

alter table public.printed_papers
  add column if not exists timed_mock_id uuid references public.timed_mocks(id) on delete set null,
  add column if not exists attempt_mode text not null default 'practice',
  add column if not exists duration_minutes integer;

alter table public.printed_papers
  drop constraint if exists printed_papers_attempt_mode_check,
  add constraint printed_papers_attempt_mode_check check (attempt_mode in ('practice', 'mock')),
  drop constraint if exists printed_papers_duration_minutes_check,
  add constraint printed_papers_duration_minutes_check
    check (duration_minutes is null or duration_minutes between 1 and 600);

create index if not exists idx_printed_papers_timed_mock
  on public.printed_papers (timed_mock_id)
  where timed_mock_id is not null;

alter table public.timed_mocks
  add column if not exists kind text not null default 'custom';

alter table public.timed_mocks
  drop constraint if exists timed_mocks_kind_check,
  add constraint timed_mocks_kind_check check (kind in ('custom', 'full'));
