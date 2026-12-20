-- One student-owned set. Updating the papers and invalidating changed runs
-- together makes a merge atomic. Version protects against stale tabs and
-- generation requests finishing after an edit.
create table public.timed_mocks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  student_subject_id uuid not null references public.student_subjects(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  papers jsonb not null check (jsonb_typeof(papers) = 'array' and jsonb_array_length(papers) between 1 and 12),
  runs jsonb not null default '{}'::jsonb check (jsonb_typeof(runs) = 'object'),
  version integer not null default 1,
  updated_at timestamptz not null default now()
);
create index timed_mocks_owner_idx on public.timed_mocks (user_id, updated_at desc);
create index timed_mocks_subject_idx on public.timed_mocks (student_subject_id);

-- Runs contain answer keys. Only server routes can access the underlying
-- rows. They check user_id and return an allow-listed view of each run.
alter table public.timed_mocks enable row level security;
revoke all on public.timed_mocks from public, anon, authenticated;
grant select, insert, update, delete on public.timed_mocks to service_role;
