import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createStudySessionLog } from './studySessionLog';

type Row = { id: string; deck_id: string; duration_minutes: number; cards_studied: number };

/** A table that applies each upsert when it finishes, the first ones slowest. */
const fakeDb = (fail: (call: number) => boolean = () => false) => {
  const table = new Map<string, Row>();
  let calls = 0;
  const upsert = async (rows: Row[]) => {
    const call = ++calls;
    await new Promise((resolve) => setTimeout(resolve, 100 - call * 10));
    if (fail(call)) return { error: { message: 'offline' } };
    rows.forEach((row) => table.set(row.id, row));
    return { error: null };
  };
  return { db: { from: () => ({ upsert }) } as unknown as SupabaseClient, rows: () => [...table.values()] };
};

describe('createStudySessionLog', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps one row per deck, saved without finishing', async () => {
    const { db, rows } = fakeDb();
    const log = createStudySessionLog(db, 'student');
    ['a', 'a', 'b'].forEach((deck) => log.record(deck));
    await vi.runAllTimersAsync();
    expect(rows().map((row) => [row.deck_id, row.cards_studied])).toEqual([['a', 2], ['b', 1]]);
    expect(log.cardsStudied()).toBe(3);
  });

  it('shares the session minutes between decks', async () => {
    const { db, rows } = fakeDb();
    const log = createStudySessionLog(db, 'student', new Date(Date.now() - 10 * 60000));
    ['a', 'b', 'c'].forEach((deck) => log.record(deck));
    const saved = log.finish();
    await vi.runAllTimersAsync();
    expect(await saved).toBe(true);
    expect(rows().reduce((sum, row) => sum + row.duration_minutes, 0)).toBe(10);
  });

  it('makes good a failed save on the next, and reports a failed finish', async () => {
    const flaky = fakeDb((call) => call === 1);
    const log = createStudySessionLog(flaky.db, 'student');
    log.record('a');
    log.record('a');
    await vi.runAllTimersAsync();
    expect(flaky.rows()[0].cards_studied).toBe(2);

    const offline = createStudySessionLog(fakeDb(() => true).db, 'student');
    offline.record('a');
    const saved = offline.finish();
    await vi.runAllTimersAsync();
    expect(await saved).toBe(false);
  });

  it('writes nothing for a session with no cards', async () => {
    const { db, rows } = fakeDb();
    expect(await createStudySessionLog(db, 'student').finish()).toBe(true);
    expect(rows()).toEqual([]);
  });
});
