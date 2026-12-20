-- List active mocks without fetching the questions, answers or marking keys.
set local lock_timeout = '3s';
alter table public.timed_mocks
  add column in_progress boolean generated always as (
    jsonb_path_exists(runs, '$.* ? (@.state == "live" || @.state == "locked")')
  ) stored;
