-- The day the student's school sits a mock, chosen when the mock is created and
-- counted down on the revision planner beside the real exam dates. Optional: a
-- custom mock done as extra practice has no date. Nullable with no default, so
-- every existing mock is simply unscheduled.
alter table public.timed_mocks
  add column if not exists scheduled_for date;
