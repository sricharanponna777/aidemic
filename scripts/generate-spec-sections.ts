/**
 * Writes the migration that stores the exam boards' own specification numbering, from
 * src/lib/curriculum/specSections.json.
 *
 *   bun run scripts/generate-spec-sections.ts
 *
 * The JSON was read from the boards' specification PDFs on 25 December 2026. It holds each
 * section's number and, where the document has a clean one, its heading; never the wording of the
 * content, which is the boards' copyright. Every insert is an upsert, so the file can be re-run.
 */

import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import documents from '../src/lib/curriculum/specSections.json';

const OUT = join(process.cwd(), 'supabase/migrations/20261226100000_specification_sections.sql');
const q = (value: string) => `'${value.replace(/'/g, "''")}'`;

const documentRows = documents.map(
  (d) =>
    `  (${[d.code, d.board, d.qualification, d.title].map(q).join(', ')}, array[${d.courses.map(q).join(', ')}], ${q(d.url)}, ${q(d.version)})`
);
const sectionRows = documents.flatMap((d) =>
  d.sections.map(
    ([reference, heading, part], position) =>
      `  (${q(d.code)}, ${q(part ?? '')}, ${q(reference)}, ${heading ? q(heading) : 'null'}, ${position})`
  )
);

writeFileSync(
  OUT,
  `-- The GCSE and A-Level specifications of AQA, Edexcel and OCR: one row per document, with the
-- link and version it was read from, and one row per numbered section. A course whose document
-- does not number its content has a document row only.
--
-- Written by scripts/generate-spec-sections.ts from src/lib/curriculum/specSections.json. Do not
-- edit by hand. Read-only to signed-in users, like the rest of the curriculum; no write policy.

create table if not exists public.specification_documents (
  code text primary key,
  board text not null,
  qualification text not null,
  title text not null,
  courses text[] not null, -- specifications.name of every course that sits it
  url text not null,
  version text not null
);

create table if not exists public.specification_sections (
  code text not null references public.specification_documents (code) on delete cascade,
  part text not null default '', -- set only where one document's numbering restarts
  reference text not null,
  heading text,
  position integer not null,
  primary key (code, part, reference)
);

alter table public.specification_documents enable row level security;
alter table public.specification_sections enable row level security;

drop policy if exists "Signed-in users can view specification documents" on public.specification_documents;
create policy "Signed-in users can view specification documents"
  on public.specification_documents for select to authenticated using (true);
drop policy if exists "Signed-in users can view specification sections" on public.specification_sections;
create policy "Signed-in users can view specification sections"
  on public.specification_sections for select to authenticated using (true);

revoke all on public.specification_documents, public.specification_sections from anon, authenticated;
grant select on public.specification_documents, public.specification_sections to authenticated;

insert into public.specification_documents (code, board, qualification, title, courses, url, version) values
${documentRows.join(',\n')}
on conflict (code) do update set
  board = excluded.board, qualification = excluded.qualification, title = excluded.title,
  courses = excluded.courses, url = excluded.url, version = excluded.version;

insert into public.specification_sections (code, part, reference, heading, position) values
${sectionRows.join(',\n')}
on conflict (code, part, reference) do update set heading = excluded.heading, position = excluded.position;
`
);
console.log(`${documentRows.length} documents, ${sectionRows.length} sections -> ${OUT}`);
