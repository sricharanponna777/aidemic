-- Mock 1, Mock 2 and Custom Mock papers no longer have a date, so those saved
-- with one lose it. Full mocks keep their real exam dates. Paper order is kept,
-- since papers are sat in order; version and updated_at are left alone, because
-- nothing the student did has changed.
update public.timed_mocks m
set papers = (
  select jsonb_agg(p.paper - 'date' order by p.n)
  from jsonb_array_elements(m.papers) with ordinality as p(paper, n)
)
where m.kind = 'custom'
  and jsonb_path_exists(m.papers, '$[*].date');
