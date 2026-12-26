# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
bun run dev        # Start dev server at http://localhost:3000
bun run build      # Production build
bun run start      # Start production server
bun run lint       # ESLint 9 with Next.js config
bun run typecheck  # tsc --noEmit
bun run test       # Vitest, tests colocated as src/**/*.test.ts
```

The package manager is **Bun** (not npm/yarn). Always use `bun` for installing packages.

Tests run on **Vitest** ([vitest.config.ts](vitest.config.ts)), colocated beside the module under test. `evals/` holds model-accuracy gates that only run with `RUN_EVALS=1`.

## Architecture

AIDemic is an AI-powered study platform built on **Next.js 16 App Router** with TypeScript, Supabase (Postgres + Auth), and an OpenAI-compatible API abstraction.

### Route Protection

Middleware in [src/proxy.ts](src/proxy.ts) guards `/dashboard/*` and `/admin/*` routes using `supabase.auth.getUser()`. Unauthenticated requests redirect to `/login`; authenticated users visiting `/login` redirect to `/dashboard`. Role gating for `/dashboard/teacher/*`, `/dashboard/parent/*` and `/admin/*` is also enforced here (defense-in-depth only — RLS is the real backstop). A `school_admin` account is bounced off **every** `/dashboard` page to `/admin`, so the role is resolved on all of them, not only the gated prefixes.

The matcher is deliberately **wider than the routes it authenticates**, because the same middleware sets the Content-Security-Policy (see below). `requiresAuthCheck()` gates the Supabase client and its `getClaims()` round trip to the original prefixes, so widening the matcher did not put a database call on every request.

### Content-Security-Policy

Built per request in [src/lib/csp.ts](src/lib/csp.ts) and set by the middleware, not by `next.config.ts` — a nonce cannot be a static header. There are **two policies**, and the split is load-bearing:

- **`/dashboard/*` and `/admin/*`** get `'nonce-…' 'strict-dynamic'` and no `'unsafe-inline'`. Next can only stamp a nonce onto its inline bootstrap scripts on pages it renders **per request**, which is why [src/app/dashboard/layout.tsx](src/app/dashboard/layout.tsx) and [src/app/admin/layout.tsx](src/app/admin/layout.tsx) are thin server wrappers carrying `export const dynamic = 'force-dynamic'` around their client shells. Remove that flag and every page under it is prerendered, its script tags lose the nonce, and the browser blanks the app.
- **Everything else** keeps `'unsafe-inline'`. Public pages are statically prerendered, so their script tags cannot carry a nonce; sending one would block every script. They hold no session and no user data.

Neither policy allows `'unsafe-eval'` in production — nothing in the client bundle calls `eval()` or `new Function()`. `style-src` keeps `'unsafe-inline'` in both: React writes element style props as inline style attributes and KaTeX injects its own, and `style-src-attr` has no nonce mechanism at all.

### Roles

`user_profiles.role` is `student | teacher | parent | school_admin`. `school_admin` is a separate account, not a teacher (see below). Parents are a read-only projection of a linked student. Linking is **parent-initiated** (migration `20260801000000`): a parent enters the student's email or username via `request_parent_link()` — from onboarding or [src/app/dashboard/parent/layout.tsx](src/app/dashboard/parent/layout.tsx) — which inserts a `pending` row with `link_source='parent'`; the student then accepts or declines it on [src/app/dashboard/family/page.tsx](src/app/dashboard/family/page.tsx) via `accept_parent_link_request()` / `decline_parent_link_request()`. The request tells the parent nothing about whom it reached (migration `20261221120000`): it returns no name, so the parent first sees the student through `is_parent_of_student()`, once the link is active.

A second, teacher-initiated variant remains: a teacher generates an invite code (`link_source='teacher'`) that the parent redeems with `redeem_parent_invite_code()`. The difference is who can undo it — a student can revoke `'student'` and `'parent'` links directly (migration `20260801020000`), but a `'teacher'` link only supports `request_parent_link_revocation()`, which needs teacher approval.

The `parent_links` table and the `is_parent_of_student()` SECURITY DEFINER helper (migration `20260720100000`) drive every cross-role SELECT policy — parents never get a write policy on any table.

### UK school register and school admins

`schools` holds **every school in the UK** — 30,629 rows seeded from the four official registers by [scripts/seed-uk-schools.ts](scripts/seed-uk-schools.ts) (migrations `20260904000000`, corrected by `20260905000000`):

| Nation | Register | Rows | Headteacher | Domain |
|---|---|---|---|---|
| England | GIAS (DfE), republished daily | 25,512 | 25,481 | 24,465 |
| Wales | GIAS, `EstablishmentTypeGroup = 'Welsh schools'` | 1,569 | 26 | 61 |
| Scotland | Scottish School Roll and Locations | 2,449 | — | 2,445 |
| Northern Ireland | DE NI school-level reference data | 1,098 | — | — |

```bash
bun run seed:schools              # fetch + upsert (cached downloads)
bun run seed:schools -- --dry-run # counts only, nothing written
bun run seed:schools -- --refresh # ignore the download cache
```

Row ids are deterministic UUIDv5 values keyed on `<source>:<reference>`, so re-running is idempotent and a renamed school keeps the id its teachers are attached to. **Do not change the `NAMESPACE` constant.** [scripts/lib/tabular.ts](scripts/lib/tabular.ts) reads the CSV and .xlsx by hand rather than adding a spreadsheet dependency for a script that runs a few times a year; GIAS is Windows-1252, not UTF-8.

Because schools now pre-exist, **people are approved, not schools**. There is **no platform admin in the app** (migration `20261114000000` dropped `platform_admins`, the verification queue, `platform_approve_teacher`/`platform_reject_teacher`, and the onboarding headteacher claim with `claim_school_admin`/`request_unverified_school_admin` and the `claimed_school_admin` column). **A school admin is its own account, not a teacher** (migration `20261115000000`): `user_profiles.role = 'school_admin'`, one `school_admins(user_id, school_id)` row, and **no `teachers` row** — so an admin cannot hold classes or set work, and is never on the Staff list they manage. AIDemic appoints and removes every admin by hand, from the SQL editor; there is no co-admin promotion in the app:

```sql
select grant_school_admin('head@school.sch.uk', '<school uuid>');  -- they sign up first; any role
select grant_school_admin('head@school.sch.uk');                  -- school taken from their teacher row
select revoke_school_admin('head@school.sch.uk');                 -- back to a teacher with no profile
select set_teacher_verification('teacher@school.sch.uk', 'approved'); -- a school with no admin yet
```

All three are revoked from `anon`/`authenticated` — service role only. `grant_school_admin` deletes the account's `teachers` row, and **refuses if it has any classes** — that delete cascades through classes and assignments into students' results. `guard_school_admin_role()` stops anyone setting or clearing `'school_admin'` on their own profile, `prevent_user_profile_role_change()` (migration `20261220200100`) refuses any other role change outside the service role or `aidemic.privileged`, and `guard_teacher_privileged_columns()` refuses a `teachers` INSERT for anyone in `school_admins`, which is what "an admin cannot be a subject teacher" actually rests on.

For testing there is **AIDemic Test School** (`a1de0000-7e57-4000-8000-000000000001`, ZZ99 9ZZ), a `source = 'manual'` row that is searchable like any other; the seed upserts on `(source, urn)` and never deletes, so it survives re-seeding. Its domain is `aidemic.co.uk`. `head_name` is still seeded, as evidence to check a request against by hand; [src/lib/schools/domain.ts](src/lib/schools/domain.ts) drops shared hosts and bare public suffixes from `domains`, which matters because students now gate on them (below).

From there the school runs itself in the **school admin console** at `/admin` — **one page, staff approvals** (migration `20261116000000` dropped the overview analytics, classes and students RPCs along with their pages). It has its own top-level URL and shell, [src/app/admin/AdminShell.tsx](src/app/admin/AdminShell.tsx) (a single top bar, no sidebar), outside `/dashboard`. The proxy gates it on role `school_admin`, from the role cookie like every other role: the role only changes through the SQL functions above. Four things follow:

- **Every read and write is a `school_admin_*` RPC** — `school_admin_school()`, `school_admin_staff()`, `school_admin_set_teacher_status()` — that resolves the caller's school itself via `my_admin_school_id()` and raises `Not a school admin` otherwise; no RPC takes a school id. Hooks are in [src/hooks/useSchoolAdmin.ts](src/hooks/useSchoolAdmin.ts), all keyed under `'school-admin'`.
- **Staff rules live in one RPC.** `school_admin_set_teacher_status(id, 'approved'|'rejected')` approves, rejects, revokes and restores. The Staff page's `actionsFor()` mirrors it so it never offers a button the database refuses.
- **`is_school_admin_for()` and `my_admin_school_id()` read `school_admins`**, so removing that row drops the admin out of every RLS policy built on them (rosters, student profiles, parent links, mastery).
- **`guard_teacher_privileged_columns()` is what makes any of this real.** "Users can update their own teacher profile" is `USING (auth.uid() = user_id)` with no column restriction, so without it a teacher could PATCH themselves to `verification_status = 'approved'`. RLS cannot express "these columns are read-only to you", so a BEFORE INSERT OR UPDATE trigger guards them and they move only through SECURITY DEFINER functions that set `aidemic.privileged` for the transaction. Same reasoning as `freeze_published_assignments()`. **Any write to `teachers` touching `verification_status`, `school_id` or `verification_requested_at` has to go through an RPC** — there is no longer any client-side exception, and the old "School admins can update teachers at their school" policy is gone.
- **The unique index on `lower(name)` had to go.** There are 25 schools called "St Mary's Catholic Primary School"; `(source, urn)` keeps the seed idempotent and the browser shows town and postcode to tell them apart. `search_schools()` matches name, town or postcode, ranking exact name prefixes above trigram similarity. It ignores queries **shorter than three characters** — a trigram index cannot serve a shorter pattern, so a two-character query was a sequential scan over 30k rows on every keystroke. [src/app/onboarding/teacher/page.tsx](src/app/onboarding/teacher/page.tsx) mirrors that floor in `MIN_SEARCH_LENGTH`.

Seeded rows arrive `status = 'approved'`, so `join_class_by_invite_code()`'s school gate is unchanged. That function also **checks the student's email domain** (migration `20261118000000`): when the class's school has `domains` on record, the student's `auth.users` address must be at one of them or at a subdomain of one (`student.school.sch.uk` for `school.sch.uk`, never the reverse), or it raises `School email required…`. A school with no domains (every NI school, most Welsh ones) is open to any address. The seeded domains are website hosts, so a real school whose students sign in elsewhere needs its `domains` corrected by hand.

### Supabase Clients

Two separate clients exist for different rendering contexts:
- [src/lib/supabase-client.ts](src/lib/supabase-client.ts) — browser client (use in Client Components and hooks)
- [src/lib/supabase-server.ts](src/lib/supabase-server.ts) — server client with cookie handling (use in Server Components, Route Handlers, and middleware)

API routes read the signed-in user with `getSessionUser(supabase)` ([src/lib/sessionUser.ts](src/lib/sessionUser.ts)), which verifies the session JWT locally with `getClaims()` — the project signs with ES256 — instead of `getUser()`'s round trip to the Auth server (75–90 ms a request). It returns `getUser()`'s shape, so routes keep `authData.user.id`. The welcome route still calls `getUser()`, because it mails the address the Auth server holds now, never `user_profiles.email`.

All tables have Row-Level Security policies that enforce per-user data isolation automatically.

### Curriculum and qualifications

The curriculum tree is `curricula(country) → qualifications → exam_boards → subjects → specifications(tier) → topics → subtopics → learning_objectives`. Two curricula are seeded: **UK** (GCSE, A-Level × AQA/Edexcel/OCR) and **India**, which carries both the school qualifications (CBSE Class 10/12, ICSE, ISC, IB Diploma) and sixteen competitive entrance exams:

| Group | Qualifications (board) |
|---|---|
| National engineering / medical | JEE Main (NTA), JEE Advanced (IIT), NEET UG (NTA) |
| State CETs | TS EAMCET (TSCHE), AP EAPCET (APSCHE), MHT CET (MAHACET), KEAM (CEE), WBJEE (WBJEEB), COMEDK UGET (COMEDK) |
| National / private university | CUET UG (NTA), BITSAT (BITS), VITEEE (VIT), SRMJEEE (SRM) |
| Non-engineering | CLAT (NLU), NDA (UPSC), IPMAT (IIM) |

Entrance exams sit alongside the school qualifications rather than replacing them, since a Class 12 student typically studies for both. `nta` is shared by JEE Main, NEET UG and CUET UG — safe because `resolveSubjectId` scopes the board lookup by `qualifications.name`.

Three things follow from the non-engineering exams in particular. Their papers are not school subjects, so [subjects.ts](src/lib/ai/subjects.ts) carries slugs like `legal reasoning`, `verbal ability` and `general knowledge` purely for them. `COMEDK UGET` is the one `dbName` that does not `collapse()` onto its own slug (`comedk`), so its alias in [validation.ts](src/lib/ai/validation.ts) is load-bearing rather than a convenience — assignment marking feeds `qualifications.name` straight through `normalizeExamType`. And CUET is the only entrance exam whose syllabus is **Class 12 only**, which is why its topic lists are authored separately instead of reusing the shared `NCERT_*_TOPICS` constants.

[src/lib/ai/qualifications.ts](src/lib/ai/qualifications.ts) is the registry every other module reads. Each entry carries an `id` (the slug stored in `exam_practice_attempts.exam_type`), a `dbName` (the exact `qualifications.name`), its country, boards, grade scale, and tier scheme. Three things follow from it:

- **`id` ↔ `dbName` is a load-bearing round-trip.** `mapStudentSubjectRow` turns a `qualifications.name` into a slug; `getExamTypeLabel` turns it back into the name, which `resolveSpecificationId` uses as a **database lookup key**. If they ever disagree, every specification silently fails to resolve. `qualifications.test.ts` pins this.
- **`ExamType` and `ExamBoard` are derived from the registry**, not hand-written unions. Adding a qualification means adding a registry entry, not editing types across the codebase.
- **`tier` generalises the Foundation/Higher split**: CBSE Class 10 Mathematics uses Standard/Basic, IB uses HL/SL. `requiresTierSelection` and `getSpecTier` read the scheme rather than testing for `'gcse'`. No entrance exam is tiered — the EAMCET Engineering / Agriculture & Medical streams differ by which subjects a student takes (Mathematics vs Biology), not by parallel routes through one subject.

Grade boundaries live in [src/lib/ai/gradeScales.ts](src/lib/ai/gradeScales.ts) — one table per scale (GCSE 9-1 with tier variants, A-Level A*-E, CBSE A1-E, ICSE/ISC 1-9, IB 1-7), plus the `edexcel -2 / ocr -1` board adjustment that applies to UK boards only. `averagePredictedGrade` deliberately always uses the **untiered** ladder; switching it to the tier ladder would move existing predicted grades.

The entrance exams report a percentile or an all-India rank rather than a grade, so their "grade" is an **outcome band**. Eleven scales cover the sixteen exams:

- **Percentile ladders** — `jee-main`, `state-cet` (the four state CETs share it), `cuet`. `state-cet` is deliberately percentile rather than rank: those pools run from ~80k (COMEDK) to ~500k (MHT CET), so one rank ladder would mean four different things.
- **Rank ladders** — `jee-advanced`, `eamcet`, `private-univ-entrance` (VITEEE + SRMJEEE), `clat`, `ipmat`.
- **Score ladders**, where the band is literally that percentage of the marks available — `neet-ug` (/720), `bitsat` (/390), `nda` (/900).

The boundaries map percentage scored on a practice set onto the band that percentage of the real paper has historically produced, so they are indicative only: real cut-offs move with the cohort every year, and most of these papers carry negative marking that a practice set does not. Each `boundaryNote` says so, and `gradeScales.test.ts` pins that wording.

Because those bands are neither 1-9 numerics nor A*-E letters, [src/lib/gradeTone.ts](src/lib/gradeTone.ts) colours **every non-UK scale** from the grade's position on its own ladder (bottom third red, middle amber, top green). GCSE and A-Level keep their hand-written branches: GCSE's boundary falls after index 3 of 10 and A-Level's after index 2 of 7, and no single fraction reproduces both. `gradeTone.test.ts` pins the UK colours against exactly that regression.

India's curriculum data is authored in [scripts/data/india-curriculum.ts](scripts/data/india-curriculum.ts) and is the single source for both `specifications.json` and the SQL seeds, so the two cannot drift:

```bash
bun run scripts/generate-india-curriculum.ts            # regenerate JSON + SQL
bun run scripts/generate-india-curriculum.ts --apply    # also upsert into the DB
bun --env-file=.env.local run scripts/seed-curriculum-subtopics.ts --country india
```

Row ids are deterministic UUIDv5 values keyed on each row's path in the tree, so regenerating is idempotent. **Do not change the `NAMESPACE` constant** — every seeded id depends on it. The subtopic generator is resumable (it skips topics that already have subtopics) and rewrites its migration from the full set each run.

Note that `getMajorTopicsForQualification` in [src/lib/ai/majorTopics.ts](src/lib/ai/majorTopics.ts) holds **UK-only** static topic lists and returns `[]` for other qualifications; `getQualificationTopicError` treats an empty list as "no opinion" rather than "nothing allowed". Non-UK topics are validated against the seeded `topics` table and the AI relevance gate instead.

**Edexcel and OCR were seeded with copies of AQA's topic lists** (Edexcel GCSE Biology held "Cell biology … Ecology"). Migration `20261221210000` re-seeds the 47 affected courses (65 specification rows, each tier separately) with the boards' own topics from [src/lib/curriculum/boardTopics.ts](src/lib/curriculum/boardTopics.ts). [majorTopics.ts](src/lib/ai/majorTopics.ts) uses those lists **instead of** the subject's AQA-shaped base list, so validation and the topics table agree. The migration is written, never hand-edited, by:

```bash
bun --env-file=.env.local run scripts/generate-uk-board-curriculum.ts   # fill missing subtopics, then write SQL
bun run scripts/generate-uk-board-curriculum.ts --sql                   # SQL from the cache only, no model calls
```

Subtopics come from model calls per specification and tier (15 topics a call), cached in [scripts/data/uk-board-subtopics.json](scripts/data/uk-board-subtopics.json) (committed, and pinned by `boardTopics.test.ts`), so regenerating the SQL costs nothing. Topic ids are UUIDv5 of `spec|tier|topic`; **do not change that script's `NAMESPACE`**. The migration refuses to run if any mastery, review, flashcard, plan, assignment or confidence row references a topic it replaces. On 21 December 2026 none did: the only Edexcel/OCR evidence was on Edexcel GCSE Maths, which is not re-seeded. Left out on purpose, as the file's header explains: Maths (shared DfE strands), History (its topics are its spec options), English Literature (set-text options) and English Language (offered with AQA only). The same migration removes **Edexcel GCSE Economics**, which Pearson does not offer (only the International GCSE), and it is gone from `specifications.json` too.

**`BOARD_TOPICS` is frozen as that migration wrote it**, because it may already be applied. The same script writes a second migration, `20261222100000`, so that every real option of every UK course can be picked in a full mock:

- It **re-seeds** OCR A-Level Biology B from `LATER_BOARD_TOPICS` (its five modules, confirmed from H422) and four History courses from their `options` in `specifications.json`. Those options were stale or incomplete: OCR GCSE History A's period study now ends in 1975, not c2001. The four are OCR GCSE History A and B, Edexcel A-Level History and OCR A-Level History, all read from the boards' 2026 specifications.
- It **adds** the options the first seed missed, from [src/lib/curriculum/addedTopics.ts](src/lib/curriculum/addedTopics.ts): AQA History, Geography, Physics and Psychology options, and two Edexcel GCSE History period studies. Existing rows are left alone. It refuses if a name is already there, since that name's subtopics would point at a topic id it never inserted. `majorTopics.ts` adds these names to the course's list.
- It **removes Edexcel A-Level Computer Science**, which is not on Pearson's list of reformed A-levels.

English Literature set texts are spec `options`, not topics, so the current AQA, OCR and Edexcel lists live in `specifications.json` alone. AQA retired The History Boys, The Curious Incident… and Never Let Me Go after 2024, and added Princess & The Hustler, Leave Taking, My Name is Leon and the Worlds and Lives cluster. The GCSE lists at OCR (J352 v3.0, November 2025) and Edexcel (1ET0 Issue 2 and its Poetry Anthology Issue 4) were corrected on 22 December 2026: OCR never set The Tempest or Journey's End, and the list lacked The Merchant of Venice, Much Ado, The War of the Worlds, Jane Eyre, Animal Farm, DNA, Leave Taking and the Youth and Age cluster; Edexcel's lacked three Shakespeare plays, Jane Eyre, Silas Marner, eight post-1914 texts and the Time and Place and Belonging clusters. A mock created with a removed option is refused at `generate` (`sameFullPaper`). The **A-Level** lists in that file are still unchecked and some are wrong (Edexcel 9ET0 prescribes no Great Gatsby).

**French, German and Spanish** are offered at AQA and Edexcel, GCSE (tiered) and A-Level: OCR has offered none of them since 2016. [src/lib/curriculum/languages.ts](src/lib/curriculum/languages.ts) holds their topics, read from the specifications on 23 December 2026: AQA GCSE's three themes, Edexcel GCSE's six contexts, each A-Level's four themes, the A-Level set works (one topic per text or film, named "Title (Author)" or "Title (film, Director)"), and a Grammar topic each. `majorTopics.ts` validates against it, and migration `20261224100000`, written by `bun run scripts/generate-language-curriculum.ts` (topic ids UUIDv5 of `spec|tier|topic`; **do not change its `NAMESPACE`**), seeds it. Topic names are seeded names: renaming one without a new migration breaks the course's full mock. `languageRules` in [courseContext.ts](src/lib/ai/courseContext.ts) tells every generation and marking prompt that a language course tests the language itself (left alone, the model wrote English questions about healthy living), and in which language each level sets its questions: English at GCSE, the language at A-Level. The answer editor offers the language's accented letters (`ACCENTS`), and `lowEffort.ts` counts accented vowels as vowels, so "brûlé" and "tschüss" are not keyboard mash.

UK GCSE and A-Level entries in [specifications.json](src/lib/ai/specifications.json) also carry `paperMarks`, the marks on the specification's largest written paper, checked against each board's specification on 21 December 2026 (OCR A-Level Biology B's corrected to 110). A mock paper may carry one and a half times it (`maxTotalMarks` in [src/lib/mocks/model.ts](src/lib/mocks/model.ts)), and a course without one, such as India's, keeps 120. The India generator rewrites only its own branches, so the field survives regeneration, and `model.test.ts` fails if a GCSE or A-Level specification is added without it.

### AI Integration

[src/lib/ai/config.ts](src/lib/ai/config.ts) centralizes the OpenAI-compatible client. It supports OpenAI, OpenRouter, and local LLMs via environment variables — no provider is hardcoded. All API routes under `src/app/api/ai/` follow the same pattern: validate input → call the AI config → extract JSON from the response via [src/lib/ai/json.ts](src/lib/ai/json.ts) → return structured data.

A model's time grows with the length of its reply, so long outputs are requested **in parts at once** ([src/lib/ai/parts.ts](src/lib/ai/parts.ts)): a free-form question set of more than 10 questions in parts of at most 4, and marking in groups of 4 model-marked answers. Each generation part is told its slice of the content; only the first part searches the web or may write shared `sourceMaterial`; plot and diagram quotas are spread so the set gets what one request would; and a question one part repeats from another in other words (`isNearRepeat`, 0.75 shared content words) is dropped for the backfill to replace. A failed part is backfilled (questions) or re-marked by the skipped-question retry (marking) rather than failing the request. A set with **no topic** mixes the course's: Smart Practice sends its topic list shuffled as `topicPool` (shuffled so the client cache never replays a mix), each question gets the next topic (`shareTopics` in parts.ts), so parts get different topics instead of a slice, and no AI topic check runs, because the model refuses an empty topic. Sets of 10 or fewer, flashcard decks and AQA English Language practice papers stay one request: the production model thinks before it answers, a fixed cost per request that cancelled the gain on short replies (measured 21 December 2026), and English papers number fixed slots. Mocks have their own split (below): batches of 5 slots, six at a time, and English papers a section at a time. `AI_PARALLEL_PARTS=off` sends everything as one request again. Thinking is left on deliberately (decided 21 December 2026): every quality measurement ran with it, and no test or eval checks that a generated answer key or a mark is correct. Turn it down with OpenRouter's `reasoning` setting only one route at a time and alongside such a check; the subtopic classifier is the only call with an accuracy eval in `evals/`. On OpenRouter `max_tokens` covers that reasoning as well as the reply, so a cap must leave room for it: generate-questions adds `REASONING_ALLOWANCE` (8,000) to what each reply needs, after a flat 6,000 cut a mock batch off about 1,000 tokens into its JSON and a cap of 80 stopped the topic check at `{"valid` on every call.

### Board specifications

[specSections.json](src/lib/curriculum/specSections.json) holds the 99 AQA, Edexcel and OCR GCSE and A-Level specification documents (code, link, version) and 6,908 of their section numbers, read from the boards' PDFs on 25 December 2026. `bun run scripts/generate-spec-sections.ts` writes migration `20261226100000` from it, which puts the same rows in `specification_documents` and `specification_sections`; the app itself reads the JSON, through [specSections.ts](src/lib/curriculum/specSections.ts) (server-only by weight).

- **Numbers and headings only.** The wording of the content is the boards' copyright and is deliberately not stored. A heading is null where the PDF had no clean one, which is most statement-level numbers.
- **27 documents have no sections**, because they do not number their content or repeat their numbers in every topic: most English and History courses, the Edexcel languages, OCR Psychology, Edexcel A-Level Chemistry and Physics, and OCR's Business, Chemistry B and Maths B (MEI) A-Levels. References for those courses, and for any course outside GCSE and A-Level, are not checked.
- `part` is set only where one document restarts its numbering: Edexcel Combined Science, Edexcel A-Level Maths and OCR A-Level Economics.
- AQA's website numbers some A-Level content from 3 where the PDF starts at 4 (7136, 7182, 7702, 7712, 7717). The PDF's numbers are stored.
- The PDFs were parsed by a one-off script that is not in the repo. For a new version of a specification, correct the JSON and write a new migration.

### Question metadata

Every generated question (Smart Practice, assignments, mocks) carries `metadata` (`QuestionMetadata` in [types.ts](src/types.ts)) inside its stored JSON, so there is no table or migration: exam board, specification code, subject, tier, paper, topic, specification reference, assessment objective, skill, question type, difficulty, estimated minutes, required practical and validation status. Command word, marks and mark scheme stay the question's own fields and are not copied. Questions stored before it have none, so always read it as optional. The review queue's one-question MCQs do not carry it.

- [describeQuestion.ts](src/lib/ai/describeQuestion.ts) fills it in. Course, paper, topic, form and time come from the app's own tables (`specSections.json` for the code, `REAL_PAPERS` for the paper and minutes per mark); the model writes only `METADATA_FIELDS`. **The specification reference is the model's recall**: it is dropped unless the board's document has that section (`findSection`, below), but nothing checks that it is the section the question tests. That file is server-only by weight; browser code uses [questionMetadata.ts](src/lib/questionMetadata.ts).
- `validationStatus` is `checked` once a mock question passes `verify`, `approved` when a teacher publishes the assignment, and otherwise `unreviewed` (English and listening mocks included, which have no such check). `coercePaperQuestions` resets it, because that payload comes from the browser.
- It names what is being tested, so the student-safe projections leave it out. Teachers see it, read-only, under each question of a draft ([QuestionMetadataPanel.tsx](src/components/teacher/QuestionMetadataPanel.tsx)).

### Assessment objective balance

[objectives.ts](src/lib/ai/objectives.ts) holds the weighting of AO1-AO4 for every GCSE and A-Level course outside English, History and the languages, from the boards' own tables (read 26 December 2026), per paper where the papers differ and per tier for GCSE Maths. Every question is given its objective **before** it is written: a mock's marks are split exactly (`planObjectives`, on `Slot.objectives`, over the whole paper so batches written apart still add up), and a practice set or assignment gets one objective a question (`spreadObjectives`), because the model chooses its marks. `objectiveRules` puts the definitions in the prompt, with the rule that anything but knowledge must first give material to work on.

Before it, an independent model marking what each question really tests found a 40-mark AQA Biology mock 65-85% recall with no AO3; after it 28-58% recall (four runs) and 15-20% AO3, against a real 40/40/20. Maths stays the weakest (about 55% AO1 on a Higher paper against 40), because the model still writes "Show that" for routine manipulation. Nothing at run time checks that a question meets its objective. English mocks follow the real tasks and need no plan; History is left out because its source objectives need sources the question does not print; courses outside GCSE and A-Level have no table.

### Low-effort answers

**Nothing is marked while any question has no real answer**: a blank of any type (an unpicked MCQ, a graph or diagram never drawn on or cleared) or an answer that is no attempt ("idk", "no idea lol", "???", keyboard mash). `findMissingAnswers()` is the one check. Smart Practice, assignments, on-screen mocks and the printed paper's "Check what was read" step refuse to submit with `missingAnswerMessage()`, naming the questions; `mark-answers` refuses in every mode, before the rate limit; and `transition()` in [server.ts](src/lib/mocks/server.ts) refuses an early mock submit. A clock that runs out cannot be refused, so it leaves the attempt **unmarked** rather than scoring the gaps 0: a mock paper becomes `unanswered` (the next paper still unlocks), and Smart Practice's timed mode sets `timedOut` for good (in session storage, so a reload cannot buy extra time) until the student retries with a fresh clock. A printed paper with a question left blank on the sheet cannot be marked until the student types an answer at the review step. The rules in [src/lib/lowEffort.ts](src/lib/lowEffort.ts) are **deliberately conservative**: mash rules read words in lowercase or with only a first capital (phones type "Asdfgh"), and in capitals or beside a digit only a run along the keyboard counts, so formulae, acronyms and maths are never caught. A non-answer phrase or sentence ("I don't know how to do this") counts only as the whole answer ("not sure, but it's osmosis" is real). A written question of 6 marks or more also needs at least five words, unless the answer has a number, maths or only single letters. A lone letter ("w", "ww") counts only when the question asks for one (a symbol, unit, vitamin, gap…) or uses that letter itself. `lowEffort.test.ts` pins the real short answers that must pass ("Paris", "x = 3", "NaCl", "CCTV", "Testing"). MCQ, plot and diagram answers are only checked for being blank, never for effort.

**Nor is anything marked while a written answer has nothing to do with its question** ("cheese" to "Explain osmosis"). [answerRelevance.ts](src/lib/ai/answerRelevance.ts) asks a very cheap model (`AI_RELEVANCE_MODEL`, by default DeepSeek V4.1 Flash on OpenRouter, sent only to hosts that do not keep the data), about a second a check. A wrong answer is still an answer: only the marker judges right or wrong. Every failure lets the answer through. `mark-answers` runs it after the rate limit and answers 422 with `irrelevant`; for an on-screen mock it runs in `/api/mocks` at `submit` instead, while the answers can still be changed, and a paper whose clock ran out becomes `unanswered`. Run `RUN_EVALS=1 bun --env-file=.env.local run test evals/answerRelevance` before changing the prompt or the model; it allows no genuine attempt to be refused.

### Spaced Repetition

[src/lib/spacedRepetition.ts](src/lib/spacedRepetition.ts) implements the SM-2 algorithm. `updateSpacedRepetition()` computes the next review interval and ease factor. The dashboard aggregates retention rates, streaks, and goal progress using helpers from this file.

**Due counts and sessions.** Every "N due" total (sidebar badge, Daily Review, Flashcard Revision) reads `useDueFlashcards`, so they cannot disagree; it re-counts each minute, because a learning step brings a card back in 1 or 10. `sessionCardCount` ([src/lib/flashcardsDue.ts](src/lib/flashcardsDue.ts)) sizes a Daily Review: every due card up to 20, else 15. Both pages write `study_sessions` only through [src/lib/studySessionLog.ts](src/lib/studySessionLog.ts), which saves after **every** graded card so that leaving early keeps the session, one row per deck, the decks sharing its minutes because every total sums the rows. Re-saving needs the UPDATE policy from migration `20261224130000`.

### Shared Types

All TypeScript interfaces are in [src/types.ts](src/types.ts). Add new shared types here rather than co-locating them with components.

### Rich Content

- **Markdown + math:** one pure function, `renderRichText()` in [src/lib/richText.ts](src/lib/richText.ts), renders every formula with `katex.renderToString` (no auto-render, no DOM mutation, identical on server and client). Use [MarkdownContent](src/components/MarkdownContent.tsx) for all of it, a student's own answer included. Students type answers in [MathAnswerEditor](src/components/MathAnswerEditor.tsx), a Tiptap editor with inline maths nodes (fx expands a LaTeX panel; clicking a formula edits it). **It refuses a paste of more than one character** (`pastedCharacter`), in the fx panel too, wherever it is used. **Its value is Tiptap HTML, not text**: `mark-answers` runs every answer through `answerToText()` in richText.ts *before* `safe()`, which would otherwise strip the maths nodes (`<span data-type="inline-math" data-latex="…">`) outright. That conversion keeps bold, lists, sub/superscripts and LaTeX and drops colour, highlight and alignment, so stored `answers_payload` is text. Plain text going the other way (a scan transcript) is loaded through `answerToEditorHtml()`. **Never print AI text as a raw `{string}`.** Three rules are load-bearing and pinned in `richText.test.ts`: single `$` follows the pandoc rule so prices stay prices; a formula KaTeX rejects is retried with repairs and then shown as source in `.math-fallback`, never as a red error; HTML stripping touches known tag names only, so `a < b and c > d` survives.
- **Server-side:** `normalizeMathNotation` in [src/lib/ai/math.ts](src/lib/ai/math.ts) runs on already-normalised text (review queue, marking), so every rule must be idempotent — `math.test.ts` pins it. `parseJsonLenient` in [json.ts](src/lib/ai/json.ts) repairs single-escaped LaTeX (`"\sqrt{2}"`) only after a plain `JSON.parse` fails. `repairUnicodeText` ([mathText.ts](src/lib/mathText.ts)) turns a double-escaped character left as text (`\u03bc`) into the character, both in `parseJsonLenient` and in `renderRichText`, so rows stored before it display correctly too; code spans and ASCII codes are left alone.
- **Rich text editing:** Tiptap 3 (primary) in [src/components/RichTextEditor.tsx](src/components/RichTextEditor.tsx)

### Styling

Tailwind CSS 4 with PostCSS. Dark/light theme is stored in `localStorage` under the key `aidemic-theme` and managed by [src/hooks/useTheme.ts](src/hooks/useTheme.ts). Icons come from Lucide React.

Layout follows the **orbital workspace** mock in [docs/design/orbital-workspace/](docs/design/orbital-workspace/), but **not its monochrome palette** — the brand is a gradient (`accent` → `accent-2`) on the active nav item, logo and avatar: **lime green in light mode, indigo → purple in dark mode**. The light green is too pale for white text, so light-mode `accent-fg` is a deep green — never hard-code `text-white` on an accent background. Gamification has its own violet `xp` token so XP chips and bars never read as ordinary accent controls. The mock's text sizes were also too small; the shell uses 14px nav items and the mono labels, chips, meters and panels in [src/components/ui/telemetry.tsx](src/components/ui/telemetry.tsx) start at 11px. Text on `bg-accent` uses `text-accent-fg`.

**The blurting page is the reference screen.** Student pages are one `Workspace`: a `PageHeader` (mono eyebrow "Section / Page", title, chips on the right, `className="border-b border-subtle"`) over a `WorkspaceBody` whose work column ends in a `border-t` footer holding the primary action, and whose `aside` is the report column (a `PanelHeading` with a `Radar` icon, then `Panel`s and `Stat`s). Section titles are `PanelHeading`, field labels `MonoLabel`, metadata `Chip`, live counts a `StatusBar`, question numbers `QuestionNumber` (large and dark, never a mono label, on screen and on the printed sheet), and previous/next study pages `PageLinks`, a strip of filled bold buttons at the top of the work column, never mono text in the footer. Every Study page carries it in every state, before and after something is generated or started (a sub-page passes its parent's href); only a live mock sitting leaves it out; `studyNeighbours` in [nav.ts](src/lib/nav.ts) walks the Study section in sidebar order, Notes points back to Subjects, and Mocks, the last page, has no next. `PageHero` is the same header in its own card, for pages that cannot be one workspace — the printed paper page, whose sheet goes through `window.print()`. Teacher, parent and admin pages have not been moved over yet.

## Paper attempts

The loop the product is built around closes on paper: generate → **print → write by hand → photograph → upload** → transcribe → mark → weakness → mastery → review queue. The last five steps of that were already live for typed attempts; the paper arc is `printed_papers`, [src/components/PrintedPaper.tsx](src/components/PrintedPaper.tsx) (served at `/dashboard/ai-questions/paper/[paperId]`, or `/dashboard/mocks/paper/[paperId]` for a mock's sheet), and [src/app/api/ai/transcribe-scan/route.ts](src/app/api/ai/transcribe-scan/route.ts). Five things are load-bearing:

- **A printed paper is not an `exam_practice_attempts` row.** Twelve call sites read that table (eleven in `src`, one in `supabase/functions/weekly-parent-digest`) and none filter by status, so a paper sitting unmarked on a desk for three days would land in every dashboard average, the parent digest and the planner as a 0%. The attempt row is still created only when marking completes — for papers, server-side in `mark-answers` rather than by the browser, so the row cannot be lost to a locked phone. `answer_medium` (`typed` | `paper`) is how you tell them apart afterwards; `attempt_mode` still means practice-vs-mock, which is orthogonal.
- **`printed_papers` has RLS on and no policies at all.** `questions_payload` holds the mark scheme, and the paper page must render the question text to print it — so the row necessarily travels to a browser. Every student-facing read goes through [src/lib/papers/studentSafePaper.ts](src/lib/papers/studentSafePaper.ts), which is an **allow-list**: a new answer-bearing field on the generator is excluded by default rather than leaking until someone remembers it. Same decision as `20260718100000_server_authoritative_assignment_marking.sql`.
- **Transcription and marking are separate calls, and the transcriber is never shown the mark scheme.** A model shown the answer transcribes the answer it was shown, and a blank page comes back as a beautiful response. Splitting them is also what makes a scanned mark defensible: the student sees and corrects what was read *before* anything is graded, and `mark-answers` needs no multimodal model — only `transcribe-scan` does (`AI_VISION_MODEL`, falling back to `AI_MODEL`).
- **Transcripts are densified, never sparse.** A vision model asked for twelve answers routinely returns eleven, and marking indexes `answers[i]` positionally — a gap would mark question 2's answer against question 1. [src/lib/papers/transcript.ts](src/lib/papers/transcript.ts) fills gaps with `''`, which the student must fill in before the paper is marked (below). `transcript.test.ts` pins it.
- **Papers are open + MCQ only.** Plot and diagram questions are marked by deterministic code against coordinates and node labels, which a photograph cannot produce, so paper mode sends `allowPlot: false, allowDiagram: false` and `coercePaperQuestions` drops any that arrive anyway.

**The sheet is [PaperSheet.tsx](src/components/PaperSheet.tsx)**, laid out as an exam paper. A mock's opens with a front page (branding, paper code, name boxes, instructions, advice) that students are told not to photograph, so their name stays out of the scan; other papers keep a short heading. Under each written question come its marks, right-aligned, then `answerLineCount` ruled lines (2, 3, 6, 10, 12 and 16 for 1 to 6 marks, then at least 4 more a mark, rising slowly: 181 for 40); multiple choice gets boxes to cross, which the transcription prompt describes. The lines are **borders, never backgrounds**, which browsers leave out of print. In [globals.css](src/app/globals.css) the sheet prints on the named page `exam`, whose filled margin boxes keep Chrome's own URL header out, and the front page on `exam-front`, which has no margin for one. `border-*` colour utilities need `!` there, because the global `* { border-color }` rule is unlayered. A 100-mark science paper runs to about 16 question pages and a 210-mark custom mock to more than 30, hence `MAX_PAPER_PAGES` of 40.

Scans live in the **private** `paper-scans` bucket (`<user_id>/<paper_id>/<page_index>.jpg`), uploaded straight from the browser — a dozen phone photos would not survive a serverless body limit — after being downscaled to 1600px JPEG client-side. Transcription downloads them with the service role and inlines base64 rather than handing a signed URL to the AI provider. Mastery evidence lands as `source: 'homework_scan'` (weight 1.0), including for a scanned mock: the discount is transcription uncertainty, not exam conditions.

A **PDF** is accepted at that upload too — a school photocopier hands out a PDF, not a camera roll — but it never reaches storage as one. [src/lib/papers/pdfPages.ts](src/lib/papers/pdfPages.ts) renders each page to the same 1600px JPEG in the browser, so the bucket's mime allow-list, the `.jpg` path the attach route insists on, and the `data:image/...` part transcription inlines all stay exactly as they were. Two consequences: the file input carries no `capture` attribute, because that opens the camera directly on Android and would put a scanner app's PDF out of reach; and pdf.js decodes JBIG2 and JPEG 2000 through WebAssembly, which the CSP does not allow, so a page using those codecs renders white. `pdfToJpegPages` samples the canvas and reports which pages came back blank rather than letting a blank transcript be marked as zero — supporting those codecs would mean serving `pdfjs-dist/wasm/` and adding `'wasm-unsafe-eval'` to `script-src`.

## Timed mocks

`timed_mocks` (service role only, like `printed_papers`) holds a student's mock: its papers, plus one run per paper in `runs`, which carries the answer key. [src/app/api/mocks/route.ts](src/app/api/mocks/route.ts) is the only way in, and `studentView` in [src/lib/mocks/server.ts](src/lib/mocks/server.ts) is the only shape that reaches a browser. A mock is one of two `kind`s (migration `20261221200000`):

- **`custom`**: the student picks the topics, the mark total (`maxTotalMarks`) and a time from 35 minutes to 2 hours 15 (`validMinutes`), typed in hours and minutes.
- **`full`**: every real paper of the course, built by the **server** from [src/lib/mocks/realPapers.ts](src/lib/mocks/realPapers.ts). The client sends a title and, for option sections (History periods, set texts, Geography landscapes), which topics the student studied. Marks, time and topics come from the table, and `generate` rebuilds each paper from the table and refuses if the syllabus has drifted since (`sameFullPaper`).

A new mock starts on [NewMock.tsx](src/app/dashboard/mocks/NewMock.tsx): a round and a subject. **The round only names the mock** ("Biology — Mock 2") and is not stored. Final Mock opens the full-mock setup, and Mock 1, Mock 2 and Custom Mock open the custom editor. The year hints (Year 10/11, Year 12/13) apply to GCSE and A-Level only. **Only a Final Mock's papers have dates** (`Paper.date`, YYYY-MM-DD, stored in `papers`; `create-full` sends `dates` in template order). Mock 1, Mock 2 and Custom Mock have none: `parsePapers` drops any date sent, and migration `20261224120000` cleared the ones saved before the date box was removed. The client enforces that every Final Mock paper has a date, and no past dates. `datesProblem` also refuses a paper dated before an earlier one, since papers are sat in order. The route checks that order and each date's format (`scheduleDate`), and the dates are never changed afterwards. **A Final Mock takes its dates from the real exams**: [examDates.ts](src/lib/mocks/examDates.ts) has the June 2027 date of every paper of every course in `REAL_PAPERS`, read on 23 December 2026 from the six boards' final timetables (AQA GCSE v1.3 and A-level v1.2, Pearson's and OCR's finals), with each paper's component code and session. `resolveFullMock` attaches them while the series is still to come (`officialDates`), unless the student sits the subject in a later series. It also puts the papers in date order, because they are sat in order: OCR GCSE History B sits Paper 2 first, and OCR A-Level History sits Y3 first. The setup shows them as fixed, `create-full` keeps a real date over a sent one, and once the series is over the student types each date until the table is replaced. `examDates.test.ts` pins one date per paper, all inside JCQ's 10 May – 22 June window. The mocks list sends each mock's dated papers as `schedule`, and the planner counts down to every one of them beside the real papers, but it builds the plan from the real exam dates only. The planner shows all of these dates and its revision sessions on a month calendar ([PlanCalendar.tsx](src/app/dashboard/planner/PlanCalendar.tsx)), with the chosen day listed underneath. The calendar also holds the whole timetable in `EXAM_DATES`, muted, for every course the student has no dates of their own for, and the side column's picker chooses whose days left to show: the student's subjects, or any course. Migration `20261223100000` added a single date per mock, and `20261223110000` drops it again, unused. **The same table dates the Subjects page and the planner.** Each subject has an "Examination series" choice, `student_subjects.exam_series` (migration `20261223120000`, `'June 2027'`, `'June 2028'` or null). In the table's series its papers show their real dates and sessions, locked, and the planner counts down to them (`timetabledPapers`); otherwise the student's own dates in `student_subject_papers` apply, and are kept either way. **That migration must be applied before this code is deployed**: the Subjects page and the planner select the column. When the table moves to June 2028, `SERIES_OPTIONS` moves with it and a subject still on `'June 2027'` keeps its choice but falls back to its own dates.

**A mock of either kind is fixed once it is created**: the route has no edit or delete action, and `save` only creates (it refuses a request carrying an id). The one thing left open is a custom mock's paper saved with **no topics**: once the paper before it is finished, "Choose topics" on that mock's paper list ([PaperTopics.tsx](src/app/dashboard/mocks/PaperTopics.tsx)) sets its topics, time and marks through the `topics` action, once only. `save` needs topics on at least one paper, and both actions refuse topics that give a paper no question (`sittable` in [model.ts](src/lib/mocks/model.ts)): that paper could never be sat, and since papers are sat in order, neither could any paper after it.

`realPapers.ts` lists each course's papers as **blocks**, the real paper's sections. Each block has its marks and its compulsory topics or a choose-N option set, and fixed `questions` marks where the board fixes them (essay papers). `planFullPaper` ([src/lib/mocks/full.ts](src/lib/mocks/full.ts)) keeps each block at its real marks, and shuffles subtopics so a regenerated paper samples differently. Four things are load-bearing:

- **Names in the table are seeded names.** They resolve onto `topics` rows, or for English Literature onto its set-text options. A compulsory name the syllabus lacks makes the course's full mock unavailable rather than quietly smaller; an unseeded *option* is just not offered. `realPapers.test.ts` pins every name to the lists the seed was built from, checks each course's paper count and largest paper against `papers`/`paperMarks`, and checks that blocks and fixed questions add up. Courses whose real content isn't seeded yet are in `PENDING` with a reason.
- **Marks, minutes and paper-to-topic splits were checked on 21 December 2026**, against board specifications where they could be reached and against mark schemes and revision summaries where they could not. AQA GCSE Geography Paper 3 has been 1h30 (not 1h15) since summer 2024. AQA GCSE History's per-question marks (Paper 1: 4, 4, 8, 4, 8, 12 / 4, 12, 8, 16+4; Paper 2: 8, 8, 8, 16+4 / 8, 8, 8, 16) come from mark schemes, because AQA's scheme-of-assessment page was unreachable. Edexcel GCSE History is 1h20, 1h50 and 1h30 in Pearson's current specification, not the older 1h15, 1h45 and 1h20. OCR GCSE History A's question marks come from J410's own assessment tables. **Not confirmed from a source**, so re-check these first if a student reports a mismatch:
  - Edexcel A-Level Chemistry's and Physics' topic-to-paper split
  - OCR A-Level Psychology Component 1's 90 marks
  - OCR GCSE English Literature's question split
  - Edexcel GCSE History's per-question marks (its section totals are confirmed)
  - OCR GCSE History B's question split (its sections spread their 40 marks)
  - AQA GCSE Geography's section marks
  - AQA A-Level Psychology's section marks (24 each; Research methods 48)
  - the 25/25/25 sections of AQA A-Level English Literature A and B
- **Every UK course has a full mock except English Language at Edexcel and OCR**, which students cannot pick (`PENDING`). The Edexcel and OCR entries resolve onto topics re-seeded by migration `20261221210000`, and the History, Biology B and option entries onto `20261222100000`. **Both migrations must be applied before this code is deployed.** Until they are, those courses refuse with "missing part of its real papers". OCR A-Level Business (H431, last exams 2027) and Psychology (H567, last exams 2028) are being replaced by new specifications, and their tables will need replacing when students move to them.
- **A paper's `note`** (non-calculator, pre-released material) goes into the generation prompt as `mockNote`. It is server-authored and never comes from a request.

**A mock paper has up to 60 questions** (`MAX_QUESTIONS` in [model.ts](src/lib/mocks/model.ts), which `mark-answers` also reads), and never fewer than two marks a question on average, so a 100-mark paper over 30 subtopics gets one question each. [generate.ts](src/lib/mocks/generate.ts) writes it in batches of 5, six at a time, so a long paper takes about as long as its slowest batch. Batches cannot see each other: afterwards, a batch that repeats an earlier one (`isNearRepeat`) is written once more, told every other question on the paper. `spreadMarks` gives a paper averaging three marks a question or more an extended question (`LINK_FROM`, 6 marks) in every eight, taken from its shortest, because at 30 questions the spread alone stopped at 4 marks. **Every other question of 6 marks or more tests two topics** (`linkTopics`): its focus reads "A; linked with B", the next topic in the paper's order (in a full paper, the block's) that is a different topic. The generator and the coverage check (`verify`) both require such a question to draw on both, and its `curriculumId` stays the first. Fixed formats (English) are never linked.

**English papers are written as the real ones are** ([src/lib/mocks/english.ts](src/lib/mocks/english.ts)), for all nine English courses with a full mock, and for a custom AQA GCSE English Language paper (one of its two real papers). Each block in `realPapers.ts` carries `tasks`, the real question's form for each of its `questions` (with `choice` for "one from a choice of two"), and `given`, what the real paper prints. Each block is one generation request, all at once, except a block marked `follows` (AQA English Language's writing task), which waits for the texts of the block before it. `mockSection` replaces the mock's "self-contained" rule, and `ownFormat` lifts the practice set's length limits and switches off the fixed AQA English Language format, whose four 1-mark MCQs were never the real paper. The real Paper 1 is 4, 8, 8, 20 and 40, and `realPapers.test.ts` pins `fixedMarkScheme` to the table. What a section prints:

- **`extract`: the real words of the set text.** 14 Shakespeare plays and 9 novels, from Project Gutenberg, are bundled in [src/lib/setTexts/texts/](src/lib/setTexts/texts/) as scenes and chapters (6 MB, committed). They are rebuilt by `bun run build:set-texts` ([scripts/build-set-texts.ts](scripts/build-set-texts.ts)), and only to add a text. A scene or chapter is picked by length, then the model sees it numbered and only chooses the first and last line. `cutExtract` holds the passage to the block's bounds and to whole speeches (opening on a speaker's name) or whole sentences. Any failure falls back to `randomExtract`, so a model error never leaves a question without its text. The files are read with `fs`, never imported (TypeScript would type every line), so [next.config.ts](next.config.ts) traces them into `/api/mocks`, the only route that writes a paper. **Move that route or call `generateMock` from another, and that route needs the same `outputFileTracingIncludes` entry**, or the texts are missing in production. A set text still in copyright (OCR's six modern texts) is named, never printed or quoted.
- **`anthology-poem`: a named poem from the student's cluster**, from [anthologies.ts](src/lib/setTexts/anthologies.ts), the boards' current cluster lists. The 22 public-domain poems it can print are bundled in `poems.json`, and `pickPoems` prefers one of them. The rest are named only, and the student answers from memory (GCSE is closed book) or from their own copy (Edexcel A-Level's Poems of the Decade, open book).
- **`unseen`: texts written for the paper**, to the block's `brief` (Source A and B, unseen poems, unseen prose, child language data), in `sourceMaterial` and never attributed to a real author.

The run's `source` is every section's texts in order, under the section's heading, and is what the sitting, the printed sheet and `mark-answers` show. Texts carry no line numbers, so tasks refer to paragraphs and stanzas. `mark-answers` reads up to 30,000 characters of source and 12,000 of each answer, a mock saves answers of up to 20,000 characters of editor HTML, and a transcript keeps 12,000 characters an answer, so an essay of 2,000 words survives every step. Also not confirmed from a source: OCR GCSE English Literature Component 1 Section A's 20 and 20 (its specification gives the two parts no marks), and whether each Edexcel A-Level Poetry Section A alternative has its own unseen poem (the mock prints one for both).

**Language papers** ([languagePapers.ts](src/lib/mocks/languagePapers.ts)) are Listening, Reading and Writing at GCSE, and Paper 1 and Paper 2 at A-Level, from the boards' specifications and sample papers. Speaking, which the student's teacher examines, is `NOT_SAT`: it still counts in `papers`, the setup says it is not sat here, and its paper number is skipped (a GCSE's dates carry their real numbers, AQA 1, 3, 4 and Edexcel 2, 3, 4, so Subjects and the planner keep the student's own Speaking date). GCSE **Foundation and Higher papers differ** in time, marks and questions, so `fullMockStatus` takes a Foundation course's papers from `FOUNDATION_PAPERS`. Each block carries a `note` (a translation's length, a writing task's word count, "[Photo: …]" in place of a photo) that goes into the prompt with the paper's own, and `segmentSlots` in [generate.ts](src/lib/mocks/generate.ts) writes each run of slots sharing a block format with its own note; a paper with no block formats is one run, batched exactly as before. A-Level essay blocks choose a set work each, and `buildFullPaper` refuses the same option chosen twice on one paper. `MAX_MARK_VALUE` is 50 in generate-questions and mark-answers, for Edexcel A-Level's 50-mark essays. **Not confirmed from a source**: the question marks within the GCSE comprehension sections (they follow the sample papers' totals and question counts), AQA A-Level's 10-mark summary questions and the split of its listening (5, 5, 5, 5, 10) and reading sections, and Edexcel A-Level's listening (7, 7, 8, 8) and reading (5 × 6) splits.

**Listening blocks** (`listen` on a block) are written by [listening.ts](src/lib/mocks/listening.ts), not the question generator: the model writes each question with its recording's script, text to speech (`getTTSConfig`, through [src/lib/ai/tts.ts](src/lib/ai/tts.ts), shared with podcasts) reads it in two voices, and the WAV goes to the **private** `mock-audio` bucket (migration `20261224110000`, no object policies, service role only) at `<user_id>/<run_id>/<question_index>.wav`. The script is the question's `transcript`, which **is its answer key**: it goes to `mark-answers` as `recordingTranscript`, `studentSafePaper` passes on only `listening: { plays }`, and `studentView` sends `transcripts` once a paper is marked. [/api/mocks/audio](src/app/api/mocks/audio/route.ts) streams a recording to its owner, refused while the paper is only `ready`, or from a printed sheet's row; the path always comes from the stored question. [ListeningPlayer](src/components/ListeningPlayer.tsx) caps plays as the boards do (twice at AQA GCSE, three times at Edexcel, uncapped at A-Level), counted as each play starts in session storage. A GCSE dictation is one question whose recording repeats each sentence itself: in full, in sections, in full (AQA) or three times (Edexcel, whose first sentences are printed with a gap). A recording is about 48 KB a second; a regenerated paper nobody opened has its recordings deleted (`removeRunAudio`), but a printed sheet's stay. **Both migrations must be applied before this code is deployed**: without the seed the courses cannot be picked, and without the bucket a listening paper fails to generate.

**Any mock paper can be sat on paper.** The `print` action turns a `ready` run into a `printed_papers` row, built server-side from the run's stored questions. It deliberately bypasses `coercePaperQuestions`, whose 30-mark cap would rewrite a 40-mark extended response. It sets `attempt_mode = 'mock'`, `duration_minutes` and `timed_mock_id`, and the run becomes `printed`. The sheet then goes through the ordinary paper arc above, but **stays under Mocks**: it opens at `/dashboard/mocks/paper/[paperId]` (`paperPath` in [constants.ts](src/lib/papers/constants.ts)), `PrintedPaper` moves a paper opened at the other section's URL onto its own, and `GET /api/papers` leaves it out of Smart Practice's "Papers waiting for you" tray. `mark-answers` takes `attempt_mode` and `duration_minutes` from the **row**, never from the request, and never writes `timed_mocks`. Instead, `loadMock` reads each printed run's result back at load time: a marked sheet marks the run, and a deleted sheet (or one whose attempt is gone) discards it so the paper can be regenerated. A `printed` run is not pending, so a sheet on a desk doesn't block the mock the way a live sitting does, but the next paper waits for it (below).

**Papers are sat in order**, in custom and full mocks alike (`outOfOrder` in [model.ts](src/lib/mocks/model.ts)): the route refuses `generate`, `start` and `print` on a paper until the paper before it is `marked` or `unanswered`, and the papers list and the custom editor show why. A printed sheet counts only once it is marked, because printing shows every question: counting the print would let a student print the whole mock at once. Each paper waits only on the one before it, so regenerating Paper 1 does not relock Paper 3. A paper that already has a result or a sheet out is left alone. **Migration `20261221200000` must be applied before deploying this code**: `loadOwnedPaper` selects the new columns and returns null on any error, so every printed paper would read as missing.

## Assignment draft → publish

An assignment is created as a **draft** (migration `20260903030000`): `assignments.status` defaults to `'draft'`, and the student and parent SELECT policies both require `status = 'published'`, so a draft is visible to its teacher and nobody else. The teacher reviews and edits it on [classes/[classId]/assignments/[assignmentId]/page.tsx](src/app/dashboard/teacher/classes/[classId]/assignments/[assignmentId]/page.tsx), then publishes. Three things follow:

- **Publishing is one-way and freezes the row.** `freeze_published_assignments()` is a `BEFORE UPDATE` trigger that raises on *any* update to a row whose `OLD.status` is `'published'` — edits and un-publishing alike. Students may already have answered, and their marks live in `assignment_attempts.ai_feedback` against the mark scheme as it was; editing afterwards would leave the two disagreeing forever. Nothing in the app updated `assignments` before this, so the blanket rule costs nothing — but any future write to that table has to happen while the row is still a draft.
- **It's a trigger, not an RLS `WITH CHECK`.** `WITH CHECK` only sees the NEW row, so it cannot distinguish an edit of a published assignment from the draft → published transition that must stay allowed.
- **`verifyQuestions` gates publishing**, not saving. A draft may be saved half-finished; publishing requires every question to have text, positive whole marks, an MCQ correct option pointing at a non-blank option, and — for `open` questions only — at least one mark scheme point. Plot and diagram questions are marked against their spec, so they carry no written scheme.

The backfill matters: the column was added with `DEFAULT 'published'` and only then flipped to `'draft'`, so rows that predate the migration — all of them live with students — stayed visible.

## Assignment answer keys

[src/lib/assignments/studentSafeSpecs.ts](src/lib/assignments/studentSafeSpecs.ts) projects `PlotSpec` and `DiagramSpec` down to what a student may see, and [src/app/api/assignments/[assignmentId]/route.ts](src/app/api/assignments/[assignmentId]/route.ts) applies it to every question of an **in-progress** attempt. A completed attempt still gets the full spec, because review has to show the right answer.

Both spec types interleave the question with its answer key, so stripping `correctOption`/`markScheme`/`modelAnswer` at the question level was never enough — `correctLabel`, `correctValues`, `slot.correctOption` and the endpoints of connections the student must draw were all readable in the network tab. Four consequences worth knowing:

- **The word bank is shuffled with a seed of `${assignmentId}:${index}`.** `labelBank` is built as "every blank node's correct label, in node order, then distractors", so its ordering alone gave away the mapping. The seed keeps the order stable across refreshes.
- **Templated diagrams are resolved server-side** and `diagramTemplate` is withheld while in progress — the client re-resolves from template code bundled in the browser, which would regenerate the answers it had just been denied.
- **Plot inputs may not derive axes or defaults from `correct*` fields.** They read the stored `yAxisMax`/`yAxisStep` instead, which `normalizeBar`/`normalizeLine` compute from exactly those values, so the axis is identical without reading the answer. `PlotScatterData` gained `xAxisStep`/`yAxisStep` for this reason: its y-axis step is chosen so every correct point lands on a snappable minor gridline, and re-deriving it from blanked coordinates would put the answer out of reach.
- **`frequencyPolygon` has nothing to strip.** Its correct points are `((classStart+classEnd)/2, frequency)` — all given data. Histogram density is likewise recomputed from `frequency / (classEnd - classStart)` in the component.

## Gamification (XP, streaks, leagues, badges)

Migration `20261103000000`. **XP is server-authoritative**: every table has RLS on and no client write policy, and the only write path is `award_xp()`, executable by `service_role` alone and called through [src/lib/gamification/award.ts](src/lib/gamification/award.ts) from the four routes that compute a score themselves — `mark-answers`, `blurt-review`, `flashcards/review`, `review-queue/answer`. Each echoes the result back as `xp` so the UI can show what was earned. Never pass a score taken from the request body. Five things are load-bearing:

- **It does not hang off `mastery_events`.** That log only gets a row once a question resolves onto a subtopic, and it is written in `after()` behind a classifier call. Self-practice on an unresolved topic would silently earn nothing, and the response could never say how much was earned.
- **`award_key` is the idempotency guard**: `paper:<id>`, `assignment:<id>`, `review:<item>`, `flashcard:<card>:<utc-day>`. Self-practice and blurts have no row to key on when they are marked, so they are bounded by the AI daily rate limit and the **3000 XP daily cap** instead. Self-ratings earn nothing.
- **Days and weeks are UTC**, for streaks, the cap and leagues alike. This streak is *not* the one the dashboard computes from `study_sessions` with `calculateStudyStreak`; the two can disagree until the UI moves onto `my_gamification()`.
- **Levels are not stored.** [src/lib/gamification/levels.ts](src/lib/gamification/levels.ts) derives level and rank title from `total_xp` (level L at `50·L·(L−1)` XP), so changing the curve needs no migration.
- **Two privacy rules, by design.** `class_leaderboard()` shows **real names**, but only to active members of that class and its teacher. Weekly leagues mix schools, so `my_league()` shows **usernames only** (a `Cadet-XXXX` callsign when there is none), and only `role = 'student'` accounts are ever placed — no adult is ranked alongside minors.

Leagues are Duolingo-style: on their first XP of a UTC week, a student joins a cohort of up to 30 at their tier. `close_finished_league_weeks()` settles finished weeks, scaling `promote_count`/`demote_count` from a full 30 down to the actual cohort size so a three-person cohort is not all relegated. It runs from pg_cron at Monday 00:00 UTC, and lazily from `award_xp()` *before* that function takes its user row lock, so the close never waits behind an award that is waiting on it. Badge criteria live in the `badges` table; `badge_progress()` is shared by awarding and the `my_badges()` progress bars so the two cannot disagree.

**Naming (migration `20261103010000`).** Every name must be readable by a Year 10 with little general knowledge, and its rank must be obvious. Leagues and level titles are therefore two ladders that **never share a word**:

- **League tiers are a size ladder**: Rock → Asteroid → Moon → Planet → Giant Planet → Star → Giant Star → Star Cluster → Galaxy → Universe. Names live in `league_tiers`; [src/lib/gamification/leagues.ts](src/lib/gamification/leagues.ts) mirrors them only to add a one-line `blurb`, and `leagues.test.ts` pins the mirror to the migration.
- **Level titles are a skill ladder**: Novice (L1) → Beginner (5) → Practitioner (10) → Specialist (15) → Expert (20) → Master (25) → Grandmaster (30) → Legend (40) → Apex (50), in `RANK_TITLES` with a `blurb` each.
- **Badge names state what earned them** ("5 Blurts", "7-Day Streak"). Badge **ids are unchanged** from the original names (`void-blurter`, `jovian-ascent`): `user_badges` references them without `ON UPDATE CASCADE`, and ids are never shown.
- Section headings are goal-oriented, such as Report; numbers, buttons and badge names are plain English.

**UI.** The rank panel (sidebar), league chip (top bar), [Progress page](src/app/dashboard/progress/page.tsx) and `ClassLeaderboard` (student and teacher class pages) read through SWR hooks in [src/hooks/useGamification.ts](src/hooks/useGamification.ts), all keyed under `'gamification'`. A page that gets an `xp` object back from a marking route passes it to `announceXp()` ([src/lib/gamification/client.ts](src/lib/gamification/client.ts)); the shell then shows `XpToast` and revalidates every `'gamification'` key. Nothing adds XP client-side. [rules.ts](src/lib/gamification/rules.ts) mirrors `award_xp()`'s rates for the "How XP works" panel only, and `rules.test.ts` pins it to the SQL.

**Top bar.** The bell reads `my_notifications()` (migration `20261103020000`), a SECURITY DEFINER feed **derived** from existing rows (badges earned, settled league weeks, pending parent link requests). There is no notifications table, and the RPC returns facts only — the wording lives in [src/lib/notifications.ts](src/lib/notifications.ts). "Seen" is per device in `localStorage`. Search is [CommandPalette](src/components/CommandPalette.tsx) (Ctrl/⌘+K) over the role's own nav items. It is mounted **once**, and each top bar holds only a `SearchButton`, because the shell renders a desktop and a mobile bar and two palettes would cancel each other's Ctrl+K. The Review nav item's "N due" comes from [useDueFlashcards](src/hooks/useDueFlashcards.ts), a head count that matches `isCardDue()` because `next_review_date` is a timestamptz.

**`cachedAiFetch` never stores `xp`.** `mark-answers` and `blurt-review` are cached client-side to save tokens, but a cached award replayed would announce XP that was never paid, so the field is stripped before writing. A cache hit returns the marks and earns nothing. Every key carries `CACHE_VERSION` ([src/lib/aiCache.ts](src/lib/aiCache.ts)): raise it when a cached route would answer the same request differently, such as after a marking fix, or a repeat keeps being served the old answer.

## Rate limiting

Two separate limiters, both able to run without Redis but meaningfully weaker that way:

- [src/lib/ipRateLimit.ts](src/lib/ipRateLimit.ts) — unauthenticated endpoints (`/api/auth`, `/api/auth/reset-password`). Backed by Upstash when configured so the window is shared across serverless instances; falls back to a per-process map on an outage rather than locking everyone out. **`getClientIp` counts back from the right of `X-Forwarded-For`** by `RATE_LIMIT_TRUSTED_PROXY_HOPS` (default 1): that header is a list each proxy appends to, so reading the leftmost entry let anyone reset their own limit by forging one. `checkIpRateLimit` is **async** — await it.
- [src/lib/ai/rateLimit.ts](src/lib/ai/rateLimit.ts) — per-user daily caps per AI route, via `increment_ai_usage(p_daily_limit, p_route)`, which counts in `ai_route_usage` per (user, day, route) (migration `20261220200300`). The one-argument version and its single `ai_request_counters` row per user per day are kept only for the app deployed before that migration — every route compared that one shared counter with its own cap, so five chat messages used up the day's podcasts. Drop both once no deployment calls them. The charge comes **after** a request's own validation and before its first model call, so a rejected request costs nothing. When the RPC itself errors it now **fails closed in production** and open in dev; `AI_RATE_LIMIT_FAIL_CLOSED` overrides both. Failing open there turns a database hiccup into an uncapped provider bill.

## Environment Variables

Copy `.env.local.example` to `.env.local`. Required variables:

```
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY  # server-only; bypasses RLS; needed for assignment marking
AI_API_KEY                 # OpenAI/OpenRouter/local LLM. Legacy OPENAI_API_KEY still works
```

See `.env.local.example` for the full list including OpenRouter and local LLM options.

Optional, for transactional email (see below): `BREVO_API_KEY`, `BREVO_SMTP_FROM`, `APP_NAME`, `APP_URL`, `SUPPORT_EMAIL`. If any is unset, emails are skipped with a console warning and signup still works.

Optional, for Sentry: `NEXT_PUBLIC_SENTRY_DSN` (unset = Sentry is a no-op) and, at build time only, `SENTRY_ORG` / `SENTRY_PROJECT` / `SENTRY_AUTH_TOKEN` for source-map upload. Init lives in [src/instrumentation.ts](src/instrumentation.ts) (server + proxy) and [src/instrumentation-client.ts](src/instrumentation-client.ts) (browser, with Replay on error only). Events go through the same-origin `/monitoring` tunnel, so the CSP needs no Sentry host — don't put that route behind `requiresAuthCheck()`. SDK v11 replaced `sendDefaultPii` with `dataCollection`, whose defaults collect everything; it is deliberately unset.

Optional, `ROLE_CACHE_SECRET`: signs the short-lived cookie [src/proxy.ts](src/proxy.ts) uses to skip the `user_profiles` role-check query on most dashboard navigations (defense-in-depth only -- RLS is the real backstop). Unset just disables the cache; every request re-queries as before.

### Transactional email (Brevo API)

Emails are sent through the Brevo HTTP API (`https://api.brevo.com/v3/smtp/email`) with `fetch` — there is no SMTP client or Nodemailer dependency. Two consumers:

- The Next app, via [src/lib/email.ts](src/lib/email.ts) and [src/lib/email-mailer.ts](src/lib/email-mailer.ts). Server-only (no `NEXT_PUBLIC_` prefix); returns ok: false and skips rather than throwing when unconfigured, so a missing email can never break a user flow.
- The weekly digest Edge Function, over **public HTTPS** to [src/app/api/email/bulk/route.ts](src/app/api/email/bulk/route.ts). That route **fails closed**: with `BULK_EMAIL_SECRET` unset it answers 503 and sends nothing, in every environment including dev. It also caps a batch at 100 messages, rejects a body over 1 MB, and validates every message before sending any of them. `sendBulkEmail` sends with a concurrency of 5 rather than strictly in sequence.

**Password reset does not use Supabase's mailer.** [src/app/api/auth/reset-password/route.ts](src/app/api/auth/reset-password/route.ts) calls `auth.admin.generateLink({ type: 'recovery' })`, which mints the token *without* sending anything, then sends the `password-reset` template through Brevo. The link it builds is `${APP_URL}/auth/confirm?token_hash=…&type=recovery&next=/login?mode=reset`, redeemed server-side by [src/app/auth/confirm/route.ts](src/app/auth/confirm/route.ts) via `verifyOtp`. Consequences worth knowing:

- **`APP_URL` is what the user clicks.** The old flow used `window.location.origin`, which put a localhost URL in real inboxes. Nothing in the journey touches the `*.supabase.co` host, so no Redirect URL allowlist entry is needed.
- **`verifyOtp` writes the recovery session to the SSR cookies**, which the browser client reads (`@supabase/ssr` sets them non-httpOnly) — that is how `/login?mode=reset` can call `updateUser({ password })`. [src/proxy.ts](src/proxy.ts) exempts `mode=reset` from the authenticated-user bounce off `/login` for the same reason.
- **`generateLink` is an admin call**, so it bypasses Supabase's own rate limit on `/auth/v1/recover`; the route re-imposes per-IP and per-address limits itself. It returns `ok` for unknown addresses so it can't be used to enumerate accounts.
- `PASSWORD_RESET_EXPIRY_MINUTES` in [src/lib/email.ts](src/lib/email.ts) is only the copy in the email — the real lifetime is the project's Auth email OTP expiry.

Templates live in [src/emails/templates/](src/emails/templates/) — one `.html` body each plus `manifest.json`, all sharing `_layout.html`. Three things to know before editing:

- **Adding a placeholder makes it a hard requirement for every caller** — a missing variable throws an error. [src/lib/email.test.ts](src/lib/email.test.ts) pins `welcome`'s required set.
- The template engine has no loops or conditionals, so repeated/variant content arrives through a **raw slot** the caller fills: `notification.body`, `welcome.highlights`, `weekly-digest.childrenHtml`. Never interpolate user input into one.
- Template variables use `{{name}}` for escaped output and `{{{name}}}` for raw HTML (never user input).

## Database

The migrations in `supabase/migrations/` are the **single source of truth** for the schema — apply changes through the Supabase SQL editor or Supabase MCP tools. [queries.sql](queries.sql) is a **legacy reference for the original student-learning tables only**; it predates the teacher/class/school, parent-link, podcast, and profile role/name columns and is **not runnable against a live database** (its destructive `DROP TABLE` block has been removed for that reason). **A fresh database cannot be built from the migrations alone yet**: `user_profiles`, `flashcards`, `flashcard_decks`, `study_sessions` and `generated_videos` are created only in `queries.sql`, so the replay fails at the first migration that alters one of them. Production's `supabase_migrations.schema_migrations` is also incomplete — several committed migrations were never applied (three of them restored by `20261220200700`) — so check the live catalog (`pg_policies`, `pg_proc`, `pg_trigger`), not the history, before assuming a migration is live.

### Weekly parent digest (Edge Function + pg_cron)

[supabase/functions/weekly-parent-digest/index.ts](supabase/functions/weekly-parent-digest/index.ts) emails each parent a weekly summary of their linked children (streak, assignments completed, weak topics, latest predicted grades). It is triggered by `trigger_weekly_parent_digest()`, a `pg_cron` job scheduled in migration `20260720100000` for Mondays at 08:00 UTC via `pg_net`. Delivery goes through the app's [src/app/api/email/bulk/route.ts](src/app/api/email/bulk/route.ts) endpoint — one `POST /api/email/bulk` per 100 parents. One-time setup after applying that migration:

```bash
supabase functions deploy weekly-parent-digest --no-verify-jwt
supabase secrets set \
  APP_URL=https://yourdomain.com \
  BULK_EMAIL_SECRET=some-random-string \
  APP_NAME=AIDemic SUPPORT_EMAIL=support@yourdomain.com \
  CRON_SECRET=some-random-string
```

Then, in the Supabase SQL editor:

```sql
insert into app_config (key, value) values
  ('weekly_digest_function_url', 'https://<project-ref>.functions.supabase.co/weekly-parent-digest'),
  ('weekly_digest_cron_secret', 'some-random-string') -- must match CRON_SECRET above
on conflict (key) do update set value = excluded.value;
```

One deployment constraint:

- **The main app must be reachable over public HTTPS from Supabase's edge network** — there is no VPC peering, so `localhost` and private addresses cannot work.

`pg_net` discards the response body, so `supabase functions logs weekly-parent-digest` (a single `[weekly-digest] {...}` JSON line per run) is the only place failures surface. The function returns 500 when nothing sent and 207 on a partial failure, which lands in `net._http_response.status_code`.

### Parent-link notification (Resend + Edge Function + pg_net trigger)

[supabase/functions/parent-link-notification/index.ts](supabase/functions/parent-link-notification/index.ts) emails the relevant party when a parent_links row becomes `'active'`. It is triggered by `notify_parent_link_activated()`, an `AFTER UPDATE` trigger on `parent_links` added in migration `20260722000000`, fired the instant any operation flips a link's status to `'active'` (via `pg_net`, no cron involved). The recipient depends on `link_source`: for `'teacher'`-initiated links, emails the student (unchanged behavior); for `'parent'`-initiated links (as of migration `20260801010000`), emails the parent instead. One-time setup after applying that migration:

```bash
supabase functions deploy parent-link-notification --no-verify-jwt
supabase secrets set PARENT_LINK_NOTIFICATION_SECRET=some-random-string \
  RESEND_API_KEY=re_xxx RESEND_FROM_EMAIL="AIDemic <digest@yourdomain.com>"
```

This is the **only remaining Resend consumer** — the weekly digest now goes through email-server, so `RESEND_API_KEY` / `RESEND_FROM_EMAIL` are set here rather than reused from that section. `RESEND_FROM_EMAIL` must be a domain verified in Resend; until then it falls back to Resend's shared `onboarding@resend.dev` sender. Then, in the Supabase SQL editor:

```sql
insert into app_config (key, value) values
  ('parent_link_notification_function_url', 'https://<project-ref>.functions.supabase.co/parent-link-notification'),
  ('parent_link_notification_secret', 'some-random-string') -- must match PARENT_LINK_NOTIFICATION_SECRET above
on conflict (key) do update set value = excluded.value;
```

### Parent-link request notification (Resend + Edge Function + pg_net trigger)

[supabase/functions/parent-link-requested/index.ts](supabase/functions/parent-link-requested/index.ts) emails a student as soon as a parent submits a link request. It is triggered by `notify_parent_link_requested()`, an `AFTER INSERT` trigger on `parent_links` added in migration `20260801010000`, fired the instant `request_parent_link()` inserts a pending row with `link_source='parent'` (via `pg_net`, no cron involved). One-time setup after applying that migration:

```bash
supabase functions deploy parent-link-requested --no-verify-jwt
supabase secrets set PARENT_LINK_REQUESTED_SECRET=some-random-string
```

Reuses `RESEND_API_KEY` / `RESEND_FROM_EMAIL` already configured for `parent-link-notification` above. Then, in the Supabase SQL editor:

```sql
insert into app_config (key, value) values
  ('parent_link_requested_function_url', 'https://<project-ref>.functions.supabase.co/parent-link-requested'),
  ('parent_link_requested_secret', 'some-random-string') -- must match PARENT_LINK_REQUESTED_SECRET above
on conflict (key) do update set value = excluded.value;
```

## Guidelines for changes

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

## 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

## 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

## 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

## 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.