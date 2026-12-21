/**
 * Writes the two UK curriculum migrations behind full mocks, neither by hand.
 *
 *   bun --env-file=.env.local run scripts/generate-uk-board-curriculum.ts          # fill the cache, write SQL
 *   bun run scripts/generate-uk-board-curriculum.ts --sql                          # SQL from the cache only
 *
 *   20261221210000 re-seeds the Edexcel and OCR courses whose topics were copies of AQA's,
 *                  from BOARD_TOPICS in src/lib/curriculum/boardTopics.ts, and removes
 *                  Edexcel GCSE Economics. Its output must not change: it may already be
 *                  applied.
 *   20261222100000 re-seeds OCR A-Level Biology B (LATER_BOARD_TOPICS) and four History
 *                  courses whose seeded options were stale (their options in
 *                  specifications.json), adds the options the first seed missed
 *                  (src/lib/curriculum/addedTopics.ts), and removes Edexcel A-Level
 *                  Computer Science.
 *
 * Two steps, and neither touches the database:
 *   1. Subtopics. Model calls per specification and tier (15 topics a call) fill
 *      scripts/data/uk-board-subtopics.json, which is committed and reviewable. It is
 *      resumable: an entry already in the cache, with subtopics for every topic, is skipped,
 *      so a re-run costs nothing and an interrupted one picks up where it stopped.
 *   2. SQL. Each migration refuses to run if any student evidence references a topic it
 *      replaces. Apply them through the SQL editor like any other prod migration.
 *
 * Topic ids are UUIDv5 of "spec|tier|topic" and subtopic ids of "topic_id/name", so
 * regenerating is idempotent. Do not change NAMESPACE: every re-seeded id depends on it.
 */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BOARD_TOPICS, LATER_BOARD_TOPICS } from '../src/lib/curriculum/boardTopics';
import { ADDED_TOPICS } from '../src/lib/curriculum/addedTopics';
import { specifications } from '../src/lib/ai/subjectConfig';
import { getAIConfig, buildAIHeaders } from '../src/lib/ai/config';
import { extractChatMessageText, extractJsonWithCoercer } from '../src/lib/ai/json';

const SQL_ONLY = process.argv.includes('--sql');
const CACHE = join(process.cwd(), 'scripts/data/uk-board-subtopics.json');
const OUT = join(process.cwd(), 'supabase/migrations/20261221210000_reseed_edexcel_ocr_topics.sql');
const OUT_C = join(process.cwd(), 'supabase/migrations/20261222100000_full_mock_options.sql');
const NAMESPACE = '6c1f4e2a-93b7-4d58-a0e1-7b2d9c3f5a14';
/** History courses whose topics are their spec options, re-seeded from the verified lists. */
const HISTORY_RESEEDS = [
  'OCR GCSE History A (Explaining the Modern World)',
  'OCR GCSE History B (Schools History Project)',
  'Edexcel A-Level History',
  'OCR A-Level History',
];

const uuidv5 = (name: string): string => {
  const namespaceBytes = Buffer.from(NAMESPACE.replace(/-/g, ''), 'hex');
  const hash = createHash('sha1').update(Buffer.concat([namespaceBytes, Buffer.from(name, 'utf8')])).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x50;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

// ---------------------------------------------------------------- what to seed

type Target = { spec: string; tier: string; board: string; qualification: string; subject: string; topics: string[] };

const QUALIFICATION: Record<string, string> = { gcse: 'GCSE', 'a-level': 'A-Level' };
const findSpec = (spec: string) => {
  const found = Object.entries(specifications).flatMap(([board, byType]) =>
    Object.entries(byType).flatMap(([type, bySubject]) =>
      Object.entries(bySubject).flatMap(([subject, entries]) =>
        entries.filter((e) => e.name === spec).map((e) => ({ board, type, subject, entry: e }))
      )
    )
  );
  if (!found.length) throw new Error(`${spec} is not in specifications.json`);
  return found[0];
};
/** One target per specification row: each tier is seeded separately. */
const targetsFor = (lists: Record<string, string[]>): Target[] =>
  Object.entries(lists).flatMap(([spec, topics]) => {
    const { board, type, subject, entry } = findSpec(spec);
    return (entry.tiers?.length ? entry.tiers : ['']).map((tier) => ({
      spec,
      tier,
      board,
      qualification: QUALIFICATION[type],
      subject,
      topics,
    }));
  });
const targets = targetsFor(BOARD_TOPICS);
const reseedC = targetsFor({
  ...LATER_BOARD_TOPICS,
  ...Object.fromEntries(HISTORY_RESEEDS.map((spec) => [spec, findSpec(spec).entry.options ?? []])),
});
const addedC = targetsFor(ADDED_TOPICS);
const allTargets = [...targets, ...reseedC, ...addedC];
const cacheKey = (t: Target) => `${t.spec} :: ${t.tier || '-'}`;

type Cache = Record<string, Record<string, string[]>>;
const cache: Cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};
const complete = (t: Target) => t.topics.every((topic) => (cache[cacheKey(t)]?.[topic]?.length ?? 0) >= 3);

// ---------------------------------------------------------------- 1. subtopics

const subtopicName = (item: unknown): string | null => {
  if (typeof item === 'string') return item.trim() || null;
  if (item && typeof item === 'object') {
    for (const key of ['name', 'subtopic', 'title', 'text']) {
      const value = (item as Record<string, unknown>)[key];
      if (typeof value === 'string' && value.trim()) return value.trim();
    }
  }
  return null;
};
const coerce = (value: unknown): Record<string, string[]> | null => {
  if (!value || typeof value !== 'object') return null;
  const wrapper = (value as { topics?: unknown }).topics;
  const source = wrapper && typeof wrapper === 'object' ? wrapper : value;
  const result: Record<string, string[]> = {};
  for (const [topic, subtopics] of Object.entries(source as Record<string, unknown>)) {
    if (!Array.isArray(subtopics)) continue;
    const names = subtopics.map(subtopicName).filter((name): name is string => !!name);
    if (names.length) result[topic] = names;
  }
  return Object.keys(result).length ? result : null;
};
// The model echoes topic names back with drifting case, punctuation and dash styles.
const normalise = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, '');

const BOARD_NAME: Record<string, string> = { aqa: 'AQA', edexcel: 'Pearson Edexcel', ocr: 'OCR' };
/** A long topic list (OCR A-Level History has 58 units) is asked for in parts of this size. */
const TOPICS_PER_CALL = 15;

async function generate(t: Target): Promise<Record<string, string[]> | null> {
  const merged: Record<string, string[]> = {};
  for (let i = 0; i < t.topics.length; i += TOPICS_PER_CALL) {
    const part = await generatePart(t, t.topics.slice(i, i + TOPICS_PER_CALL));
    if (!part) return null;
    Object.assign(merged, part);
  }
  return merged;
}

async function generatePart(t: Target, topics: string[]): Promise<Record<string, string[]> | null> {
  const ai = getAIConfig();
  const tierNote = t.tier
    ? ` This is the ${t.tier} tier: ${t.tier === 'Foundation' ? 'leave out content examined only at Higher tier.' : 'include the Higher-tier content.'}`
    : '';
  const prompt =
    `You are a ${t.qualification} examiner working from the current ${BOARD_NAME[t.board] ?? t.board} specification "${t.spec}".${tierNote}\n\n` +
    `For each topic below, list 4-6 subtopics: the specific, revisable units of this specification's own content for ` +
    `that topic, in the order the specification teaches them. Be precise to this board and this specification; do not ` +
    `import content from another exam board or another course. Each subtopic is a short noun phrase (under 90 characters), ` +
    `specific enough to set exam questions on.\n\n` +
    `Topics:\n${topics.map((topic) => `- ${topic}`).join('\n')}\n\n` +
    `Return strict JSON: {"topics": {"<exact topic name>": ["subtopic", ...], ...}}. Use the topic names exactly as given.`;
  try {
    const response = await fetch(`${ai.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: buildAIHeaders(ai),
      signal: AbortSignal.timeout(180_000),
      body: JSON.stringify({
        model: ai.model,
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.2,
        response_format: { type: 'json_object' },
      }),
    });
    if (!response.ok) {
      console.warn(`  ! ${cacheKey(t)}: HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
      return null;
    }
    const result = extractJsonWithCoercer(extractChatMessageText(await response.json()), coerce);
    if (!result) return null;
    const returned = new Map(Object.entries(result).map(([topic, names]) => [normalise(topic), names]));
    const mapped: Record<string, string[]> = {};
    for (const topic of topics) {
      const names = [...new Set((returned.get(normalise(topic)) ?? []).map((n) => n.trim().slice(0, 200)))].slice(0, 6);
      // A topic the model skipped or barely filled fails the whole call, so it is retried.
      if (names.length < 3) return null;
      mapped[topic] = names;
    }
    return mapped;
  } catch (error) {
    console.warn(`  ! ${cacheKey(t)}: ${error instanceof Error ? error.message : 'request failed'}`);
    return null;
  }
}

if (!SQL_ONLY) {
  if (!getAIConfig().apiKey) {
    console.error('Set AI_API_KEY (or OPENAI_API_KEY), or pass --sql to write SQL from the cache.');
    process.exit(1);
  }
  const pending = allTargets.filter((t) => !complete(t));
  console.log(`${allTargets.length} specification tiers, ${pending.length} to generate.`);
  let cursor = 0;
  const save = () => writeFileSync(CACHE, JSON.stringify(cache, null, 2) + '\n');
  // A few in flight at once; a 429 costs more than the parallelism saves.
  await Promise.all(
    Array.from({ length: Math.min(5, pending.length) }, async () => {
      while (cursor < pending.length) {
        const t = pending[cursor++];
        let result: Record<string, string[]> | null = null;
        for (let attempt = 1; attempt <= 3 && !result; attempt++) {
          result = await generate(t);
          if (!result && attempt < 3) await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
        }
        if (!result) {
          console.log(`  x ${cacheKey(t)}: no usable subtopics after 3 attempts`);
          continue;
        }
        // Merged, not replaced: an added-topics target shares no key with a re-seed, but a
        // course's cache entry must never lose topics another target filled.
        cache[cacheKey(t)] = { ...cache[cacheKey(t)], ...result };
        save();
        console.log(`  ✓ ${cacheKey(t)} (${Object.values(result).flat().length} subtopics)`);
      }
    })
  );
}

// ---------------------------------------------------------------- 2. SQL

const missing = targets.filter((t) => !complete(t)).map(cacheKey);
if (missing.length) {
  console.error(`No SQL written: ${missing.length} specification tiers have no subtopics yet:\n  ${missing.join('\n  ')}`);
  process.exit(1);
}

const q = (value: string) => `'${value.replace(/'/g, "''")}'`;
const topicRows: string[] = [];
const subtopicRows: string[] = [];
for (const t of targets) {
  t.topics.forEach((topic, index) => {
    const topicId = uuidv5(`${t.spec}|${t.tier}|${topic}`);
    topicRows.push(`  (${q(topicId)}, ${q(t.spec)}, ${q(t.tier)}, ${q(topic)}, ${index})`);
    cache[cacheKey(t)][topic].forEach((name, order) => {
      subtopicRows.push(`  (${q(uuidv5(`${topicId}/${name}`))}, ${q(topicId)}, ${q(name)}, ${order})`);
    });
  });
}
const specRows = targets.map((t) => `    (${q(t.spec)}, ${q(t.tier)})`).join(',\n');

/** Every table whose rows would be deleted or unlinked with a course's topics. */
const EVIDENCE = `
    select 1 from mastery_events where subtopic_id in (select id from old_subtopics)
    union all select 1 from student_subtopic_mastery where subtopic_id in (select id from old_subtopics)
    union all select 1 from review_queue_items where subtopic_id in (select id from old_subtopics)
    union all select 1 from misconceptions where subtopic_id in (select id from old_subtopics)
    union all select 1 from subtopic_prerequisites
      where subtopic_id in (select id from old_subtopics) or prerequisite_subtopic_id in (select id from old_subtopics)
    union all select 1 from flashcards where subtopic_id in (select id from old_subtopics)
    union all select 1 from study_plan_items where subtopic_id in (select id from old_subtopics)
    union all select 1 from assignments
      where topic_id in (select id from old_topics) or subtopic_id in (select id from old_subtopics)
    union all select 1 from topic_performance where topic_id in (select id from old_topics)
    union all select 1 from topic_confidence tc join learning_objectives lo on lo.id = tc.learning_objective_id
      where lo.subtopic_id in (select id from old_subtopics)`;

const sql = `-- ============================================================================
-- Re-seed the Edexcel and OCR courses whose topics were copies of AQA's.
--
-- Generated by scripts/generate-uk-board-curriculum.ts from
-- src/lib/curriculum/boardTopics.ts (topics, authored from each board's
-- specification) and scripts/data/uk-board-subtopics.json (subtopics, one model
-- call per specification and tier). Regenerate rather than editing by hand.
--
-- ${targets.length} specification rows: ${new Set(targets.map((t) => t.spec)).size} courses, each tier separately.
-- Maths, History, English Literature and English Language are not touched
-- (see boardTopics.ts for why).
--
-- The replaced topics carried no student evidence when this was written
-- (21 December 2026). The guard below re-checks that at apply time and refuses
-- the whole migration if anything now references them: deleting a topic
-- cascades its subtopics, and with them mastery, review items and confidence.
--
-- Also removes Edexcel GCSE Economics, which Pearson does not offer (it has an
-- International GCSE only), with the same refusal if anyone holds it.
-- ============================================================================

set local lock_timeout = '3s';

create temporary table reseed_specs on commit drop as
select sp.id
from specifications sp
join subjects su on su.id = sp.subject_id
join exam_boards eb on eb.id = su.exam_board_id
join qualifications q on q.id = eb.qualification_id
join (values
${specRows}
) as wanted(name, tier) on sp.name = wanted.name and coalesce(sp.tier, '') = wanted.tier
where q.name in ('GCSE', 'A-Level');

do $guard$
declare
  n int;
begin
  select count(*) into n from reseed_specs;
  if n <> ${targets.length} then
    raise exception 'reseed refused: expected ${targets.length} specification rows, found %', n;
  end if;

  with old_topics as (select id from topics where specification_id in (select id from reseed_specs)),
       old_subtopics as (select id from subtopics where topic_id in (select id from old_topics))
  select count(*) into n from (${EVIDENCE}
  ) evidence;
  if n > 0 then
    raise exception 'reseed refused: % rows of student or teacher data reference the topics it would replace', n;
  end if;

  if exists (
    select 1 from specifications sp
    join subjects su on su.id = sp.subject_id
    join exam_boards eb on eb.id = su.exam_board_id
    join qualifications q on q.id = eb.qualification_id
    where sp.name = 'Edexcel GCSE Economics' and q.name = 'GCSE'
      and (exists (select 1 from student_subjects ss where ss.specification_id = sp.id)
        or exists (select 1 from classes c where c.specification_id = sp.id)
        or exists (select 1 from questions qu where qu.subject_id = su.id)
        -- The subject's generic skill objectives (command words, key terminology...) go
        -- with it; only one that something points at stops the delete.
        or exists (
          select 1 from learning_objectives lo
          where lo.subject_id = su.id
            and (exists (select 1 from topic_confidence x where x.learning_objective_id = lo.id)
              or exists (select 1 from mastery_events x where x.learning_objective_id = lo.id)
              or exists (select 1 from assignments x where x.learning_objective_id = lo.id)
              or exists (select 1 from study_plan_items x where x.learning_objective_id = lo.id)
              or exists (select 1 from questions x where x.learning_objective_id = lo.id)
              or exists (select 1 from misconceptions x where x.learning_objective_id = lo.id))))
  ) then
    raise exception 'reseed refused: Edexcel GCSE Economics is in use';
  end if;
end
$guard$;

delete from topics where specification_id in (select id from reseed_specs);

insert into topics (id, specification_id, name, order_index)
select v.id::uuid, sp.id, v.name, v.order_index
from (values
${topicRows.join(',\n')}
) as v(id, spec, tier, name, order_index)
join specifications sp on sp.name = v.spec and coalesce(sp.tier, '') = v.tier
where sp.id in (select id from reseed_specs);

insert into subtopics (id, topic_id, name, order_index)
values
${subtopicRows.join(',\n')};

-- Edexcel GCSE Economics: the specification (its topics and subtopics cascade), then its
-- subject once no specification is left under it, so the picker stops offering it.
delete from specifications sp
using subjects su, exam_boards eb, qualifications q
where sp.subject_id = su.id and su.exam_board_id = eb.id and eb.qualification_id = q.id
  and sp.name = 'Edexcel GCSE Economics' and q.name = 'GCSE';

delete from subjects su
using exam_boards eb, qualifications q
where su.exam_board_id = eb.id and eb.qualification_id = q.id
  and q.name = 'GCSE' and eb.name = 'Edexcel' and su.name = 'Economics'
  and not exists (select 1 from specifications sp where sp.subject_id = su.id);
`;

writeFileSync(OUT, sql);
console.log(`Wrote ${OUT}: ${targets.length} specification rows, ${topicRows.length} topics, ${subtopicRows.length} subtopics.`);

// ---------------------------------------------------------------- 3. SQL for 20261222100000

const missingC = [...reseedC, ...addedC].filter((t) => !complete(t)).map(cacheKey);
if (missingC.length) {
  console.error(`No SQL written for 20261222100000: ${missingC.length} specification tiers have no subtopics yet:\n  ${missingC.join('\n  ')}`);
  process.exit(1);
}

/** Refuses the migration if anyone holds the course it removes, as for Edexcel GCSE Economics. */
const inUseGuard = (spec: string, qualification: string) => `  if exists (
    select 1 from specifications sp
    join subjects su on su.id = sp.subject_id
    join exam_boards eb on eb.id = su.exam_board_id
    join qualifications q on q.id = eb.qualification_id
    where sp.name = ${q(spec)} and q.name = ${q(qualification)}
      and (exists (select 1 from student_subjects ss where ss.specification_id = sp.id)
        or exists (select 1 from classes c where c.specification_id = sp.id)
        or exists (select 1 from questions qu where qu.subject_id = su.id)
        or exists (
          select 1 from learning_objectives lo
          where lo.subject_id = su.id
            and (exists (select 1 from topic_confidence x where x.learning_objective_id = lo.id)
              or exists (select 1 from mastery_events x where x.learning_objective_id = lo.id)
              or exists (select 1 from assignments x where x.learning_objective_id = lo.id)
              or exists (select 1 from study_plan_items x where x.learning_objective_id = lo.id)
              or exists (select 1 from questions x where x.learning_objective_id = lo.id)
              or exists (select 1 from misconceptions x where x.learning_objective_id = lo.id))))
  ) then
    raise exception 'migration refused: ${spec.replace(/'/g, "''")} is in use';
  end if;`;

const specValues = (list: Target[]) => list.map((t) => `    (${q(t.spec)}, ${q(t.tier)})`).join(',\n');
const reseedTopicRows: string[] = [];
const addedTopicRows: string[] = [];
const addedNameRows: string[] = [];
const subtopicRowsC: string[] = [];
const subtopicsFor = (t: Target, topic: string, topicId: string) =>
  cache[cacheKey(t)][topic].forEach((name, order) => {
    subtopicRowsC.push(`  (${q(uuidv5(`${topicId}/${name}`))}, ${q(topicId)}, ${q(name)}, ${order})`);
  });
for (const t of reseedC) {
  t.topics.forEach((topic, index) => {
    const topicId = uuidv5(`${t.spec}|${t.tier}|${topic}`);
    reseedTopicRows.push(`  (${q(topicId)}, ${q(t.spec)}, ${q(t.tier)}, ${q(topic)}, ${index})`);
    subtopicsFor(t, topic, topicId);
  });
}
for (const t of addedC) {
  t.topics.forEach((topic, position) => {
    const topicId = uuidv5(`${t.spec}|${t.tier}|${topic}`);
    addedTopicRows.push(`  (${q(topicId)}, ${q(t.spec)}, ${q(t.tier)}, ${q(topic)}, ${position})`);
    addedNameRows.push(`    (${q(t.spec)}, ${q(t.tier)}, ${q(topic)})`);
    subtopicsFor(t, topic, topicId);
  });
}

const sqlC = `-- ============================================================================
-- Full mocks: the option topics and History units the first seed lacked.
--
-- Generated by scripts/generate-uk-board-curriculum.ts. Regenerate rather than
-- editing by hand. Every list was read from the board's own specification on
-- 21 December 2026 (see src/lib/curriculum/addedTopics.ts and boardTopics.ts).
--
-- Re-seeds ${reseedC.length} specification rows whose topics were stale or incomplete:
-- ${[...new Set(reseedC.map((t) => t.spec))].join(', ')}.
-- The guard refuses the whole migration if any student or teacher data now
-- references a topic it replaces; none did when this was written.
--
-- Adds ${addedTopicRows.length} topics to ${addedC.length} courses without touching their existing rows:
-- ${[...new Set(addedC.map((t) => t.spec))].join(', ')}.
-- It refuses if any of them is already there, since its subtopics would then
-- point at a topic id that was never inserted.
--
-- Also removes Edexcel A-Level Computer Science, which Pearson does not offer
-- among its current A-levels, with the same refusal if anyone holds it.
-- ============================================================================

set local lock_timeout = '3s';

create temporary table reseed_c_specs on commit drop as
select sp.id
from specifications sp
join subjects su on su.id = sp.subject_id
join exam_boards eb on eb.id = su.exam_board_id
join qualifications q on q.id = eb.qualification_id
join (values
${specValues(reseedC)}
) as wanted(name, tier) on sp.name = wanted.name and coalesce(sp.tier, '') = wanted.tier
where q.name in ('GCSE', 'A-Level');

create temporary table extend_c_specs on commit drop as
select sp.id
from specifications sp
join subjects su on su.id = sp.subject_id
join exam_boards eb on eb.id = su.exam_board_id
join qualifications q on q.id = eb.qualification_id
join (values
${specValues(addedC)}
) as wanted(name, tier) on sp.name = wanted.name and coalesce(sp.tier, '') = wanted.tier
where q.name in ('GCSE', 'A-Level');

do $guard$
declare
  n int;
begin
  select count(*) into n from reseed_c_specs;
  if n <> ${reseedC.length} then
    raise exception 'migration refused: expected ${reseedC.length} specification rows to re-seed, found %', n;
  end if;
  select count(*) into n from extend_c_specs;
  if n <> ${addedC.length} then
    raise exception 'migration refused: expected ${addedC.length} specification rows to extend, found %', n;
  end if;

  with old_topics as (select id from topics where specification_id in (select id from reseed_c_specs)),
       old_subtopics as (select id from subtopics where topic_id in (select id from old_topics))
  select count(*) into n from (${EVIDENCE}
  ) evidence;
  if n > 0 then
    raise exception 'migration refused: % rows of student or teacher data reference the topics it would replace', n;
  end if;

  select count(*) into n
  from topics t
  join specifications sp on sp.id = t.specification_id
  join (values
${addedNameRows.join(',\n')}
  ) as v(spec, tier, name) on sp.name = v.spec and coalesce(sp.tier, '') = v.tier and t.name = v.name
  where sp.id in (select id from extend_c_specs);
  if n > 0 then
    raise exception 'migration refused: % of the topics it would add already exist', n;
  end if;

${inUseGuard('Edexcel A-Level Computer Science', 'A-Level')}
end
$guard$;

delete from topics where specification_id in (select id from reseed_c_specs);

insert into topics (id, specification_id, name, order_index)
select v.id::uuid, sp.id, v.name, v.order_index
from (values
${reseedTopicRows.join(',\n')}
) as v(id, spec, tier, name, order_index)
join specifications sp on sp.name = v.spec and coalesce(sp.tier, '') = v.tier
where sp.id in (select id from reseed_c_specs);

-- After each course's existing topics, in the order listed. The subquery reads the table
-- as it was before this statement, so every added row counts from the same maximum.
insert into topics (id, specification_id, name, order_index)
select v.id::uuid, sp.id, v.name,
  (select coalesce(max(t.order_index), -1) from topics t where t.specification_id = sp.id) + 1 + v.position
from (values
${addedTopicRows.join(',\n')}
) as v(id, spec, tier, name, position)
join specifications sp on sp.name = v.spec and coalesce(sp.tier, '') = v.tier
where sp.id in (select id from extend_c_specs);

insert into subtopics (id, topic_id, name, order_index)
values
${subtopicRowsC.join(',\n')};

-- Edexcel A-Level Computer Science: the specification (its topics and subtopics cascade),
-- then its subject once no specification is left under it.
delete from specifications sp
using subjects su, exam_boards eb, qualifications q
where sp.subject_id = su.id and su.exam_board_id = eb.id and eb.qualification_id = q.id
  and sp.name = 'Edexcel A-Level Computer Science' and q.name = 'A-Level';

delete from subjects su
using exam_boards eb, qualifications q
where su.exam_board_id = eb.id and eb.qualification_id = q.id
  and q.name = 'A-Level' and eb.name = 'Edexcel' and su.name = 'Computer Science'
  and not exists (select 1 from specifications sp where sp.subject_id = su.id);
`;

writeFileSync(OUT_C, sqlC);
console.log(
  `Wrote ${OUT_C}: ${reseedC.length} rows re-seeded with ${reseedTopicRows.length} topics, ` +
    `${addedTopicRows.length} topics added, ${subtopicRowsC.length} subtopics.`
);
