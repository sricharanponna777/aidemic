-- Each paper of a mock now has its own date, stored on the paper in `papers`
-- (`date`, YYYY-MM-DD), so the one date per mock added by 20261223100000 is
-- unused. It never held a value. Apply only once no deployed code selects it:
-- the mocks list named the column from 8c2aa3f until this change.
alter table public.timed_mocks
  drop column if exists scheduled_for;
