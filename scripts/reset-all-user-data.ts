import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
const project = new URL(url).hostname.split('.')[0];

const TABLES: Array<[table: string, column: string]> = [
  ['printed_papers', 'user_id'],
  ['exam_practice_attempts', 'user_id'],
  ['timed_mocks', 'user_id'],
  ['mock_test_attempts', 'user_id'],
  ['mock_tests', 'user_id'],
  ['classes', 'teacher_id'],
  ['class_students', 'student_id'],
  ['assignment_attempts', 'student_id'],
  ['assignment_generation_jobs', 'teacher_id'],
  ['mastery_events', 'user_id'],
  ['student_subtopic_mastery', 'user_id'],
  ['review_queue_items', 'user_id'],
  ['topic_confidence', 'user_id'],
  ['topic_performance', 'user_id'],
  ['student_analytics', 'user_id'],
  ['flashcard_decks', 'user_id'],
  ['study_sessions', 'user_id'],
  ['user_statistics', 'user_id'],
  ['generated_podcasts', 'user_id'],
  ['generated_videos', 'user_id'],
  ['question_generation_jobs', 'user_id'],
  ['academic_terms', 'user_id'],
  ['study_goals', 'user_id'],
  ['student_subject_papers', 'user_id'],
  ['student_subjects', 'user_id'],
  ['user_subjects', 'user_id'],
  ['parent_links', 'student_id'],
  ['xp_events', 'user_id'],
  ['user_badges', 'user_id'],
  ['league_members', 'user_id'],
  ['league_cohorts', 'id'],
  ['user_xp', 'user_id'],
  ['user_activity_counts', 'user_id'],
  ['ai_route_usage', 'user_id'],
  ['ai_request_counters', 'user_id'],
];

const BUCKETS = ['paper-scans', 'generated-podcasts'];

const isMissingTable = (error: { code?: string; message?: string }) =>
  error.code === '42P01' || error.code === 'PGRST205' || /Could not find the table/i.test(error.message ?? '');

async function countRows(table: string, column: string): Promise<number | null> {
  const { count, error } = await admin.from(table).select('*', { count: 'exact', head: true }).not(column, 'is', null);
  if (error) {
    if (isMissingTable(error)) return null;
    throw new Error(`Counting ${table}: ${error.message}`);
  }
  return count ?? 0;
}

async function listFiles(bucket: string, prefix: string): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: 1000, offset });
    if (error) throw new Error(`Listing ${bucket}: ${error.message}`);
    for (const entry of data ?? []) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.id) paths.push(path);
      else paths.push(...(await listFiles(bucket, path)));
    }
    if ((data ?? []).length < 1000) return paths;
  }
}

async function main() {
  const tables = [];
  for (const [table, column] of TABLES) tables.push({ table, column, rows: await countRows(table, column) });
  const buckets = [];
  for (const bucket of BUCKETS) buckets.push({ bucket, paths: await listFiles(bucket, '') });

  const rowTotal = tables.reduce((sum, entry) => sum + (entry.rows ?? 0), 0);
  const fileTotal = buckets.reduce((sum, entry) => sum + entry.paths.length, 0);

  console.log(`\n  Project: ${url}\n`);
  for (const { table, rows } of tables) {
    if (rows === null) console.log(`  ${'-'.padStart(6)}  ${table} (not in this database)`);
    else if (rows > 0) console.log(`  ${String(rows).padStart(6)}  ${table}`);
  }
  for (const { bucket, paths } of buckets) {
    if (paths.length > 0) console.log(`  ${String(paths.length).padStart(6)}  ${bucket} files`);
  }
  console.log('\n  Kept: accounts, user_profiles, teachers, school_admins, schools and reference data.\n');

  if (rowTotal === 0 && fileTotal === 0) {
    console.log('  Nothing to delete.\n');
    return;
  }

  const answer = prompt(`  Type ${project} to delete ${rowTotal} row(s) and ${fileTotal} file(s):`);
  if (answer?.trim() !== project) {
    console.log('\n  Cancelled. Nothing was deleted.\n');
    process.exit(1);
  }

  console.log('');
  for (const { table, column, rows } of tables) {
    if (!rows) continue;
    const { error } = await admin.from(table).delete().not(column, 'is', null);
    if (error) throw new Error(`Deleting from ${table}: ${error.message}`);
    console.log(`  deleted ${String(rows).padStart(6)}  ${table}`);
  }
  for (const { bucket, paths } of buckets) {
    for (let i = 0; i < paths.length; i += 1000) {
      const { error } = await admin.storage.from(bucket).remove(paths.slice(i, i + 1000));
      if (error) throw new Error(`Deleting from ${bucket}: ${error.message}`);
    }
    if (paths.length > 0) console.log(`  deleted ${String(paths.length).padStart(6)}  ${bucket} files`);
  }
  console.log('\n  Done.\n');
}

main().catch((err) => {
  console.error(`\n  Failed: ${err instanceof Error ? err.message : String(err)}\n`);
  process.exit(1);
});
