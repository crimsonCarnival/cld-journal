import { beforeEach, describe, expect, it } from 'vitest';

import { ack, enqueue, fail, markInFlight, nextAttemptAt, nextDue, unsyncedCount } from './outbox';
import { readPreferences, writePreferences } from './preferences';
import { applyPulledPage, readCursor } from './remote';
import { migrate, rowKey } from './schema';
import type { SqlDb } from './sql';
import { openTestDb } from './test-db';

const USER = '00000000-0000-4000-8000-000000000001';
const ENTRY = '00000000-0000-4000-8000-0000000000e1';

let db: SqlDb;
beforeEach(async () => {
  db = openTestDb();
  await migrate(db);
});

const serverEntry = (overrides: Record<string, unknown> = {}) => ({
  id: ENTRY,
  user_id: USER,
  title: 'Server title',
  content_json: { type: 'doc', content: [] },
  content_text: '',
  content_schema_version: 1,
  journal_at: '2026-12-09T10:00:00Z',
  entry_timezone: 'UTC',
  entry_date: '2026-12-09',
  mood: null,
  is_favorite: false,
  deleted_at: null,
  created_at: '2026-12-09T10:00:00Z',
  updated_at: '2026-12-09T10:00:00Z',
  revision: 1,
  change_txid: '100',
  change_seq: 10,
  ...overrides,
});

describe('migrate', () => {
  it('is idempotent', async () => {
    await migrate(db);
    const row = await db.first<{ user_version: number }>('PRAGMA user_version');
    expect(row?.user_version).toBe(3);
  });
});

describe('preferences', () => {
  it('returns defaults before anything is stored', async () => {
    expect(await readPreferences(db, USER)).toEqual({
      theme: 'system',
      language: 'system',
      editorFontSize: 'medium',
    });
  });

  it('saves locally and queues one server update in the same transaction', async () => {
    await writePreferences(db, USER, { theme: 'dark' });
    expect((await readPreferences(db, USER)).theme).toBe('dark');

    const entry = await nextDue(db, Date.now());
    expect(entry?.table).toBe('user_preferences');
    expect(entry?.op).toEqual({ kind: 'update', baseRevision: null, patch: { theme: 'dark' } });
  });

  it('falls back to defaults for values this version does not know', async () => {
    await writePreferences(db, USER, { theme: 'dark' });
    await db.run("UPDATE user_preferences SET theme = 'sepia'");
    expect((await readPreferences(db, USER)).theme).toBe('system');
  });
});

describe('outbox', () => {
  const key = rowKey('journal_entries', { id: ENTRY });

  it('pushes strictly in order and holds everything behind a backed-off op', async () => {
    await enqueue(db, 'journal_entries', key, { kind: 'insert', payload: { id: ENTRY } });
    await enqueue(db, 'entry_tags', '["e","t"]', { kind: 'insert', payload: {} });

    const first = await nextDue(db, Date.now());
    expect(first?.table).toBe('journal_entries');
    await fail(db, first!, 'retry', Date.now());
    expect(await nextDue(db, Date.now())).toBeNull();
    expect(await unsyncedCount(db)).toBe(2);
  });

  it('says when the op at the head of the queue may be retried', async () => {
    expect(await nextAttemptAt(db)).toBeNull();
    await enqueue(db, 'journal_entries', key, { kind: 'insert', payload: { id: ENTRY } });
    const now = Date.now();
    await fail(db, (await nextDue(db, now))!, 'retry', now);
    const at = await nextAttemptAt(db);
    expect(at).toBeGreaterThan(now);
    expect(await nextDue(db, at!)).not.toBeNull();
  });

  it('has no retry time when only parked ops are left', async () => {
    await enqueue(db, 'journal_entries', key, { kind: 'insert', payload: {} });
    await fail(db, (await nextDue(db, Date.now()))!, 'rejected', Date.now());
    expect(await nextAttemptAt(db)).toBeNull();
  });

  it('skips parked (rejected) ops', async () => {
    await enqueue(db, 'journal_entries', key, { kind: 'insert', payload: {} });
    await enqueue(db, 'entry_tags', '["e","t"]', { kind: 'insert', payload: {} });
    await fail(db, (await nextDue(db, Date.now()))!, 'rejected', Date.now());
    expect((await nextDue(db, Date.now()))?.table).toBe('entry_tags');
  });

  it('coalesces edits to an unsent row into one op', async () => {
    await enqueue(db, 'journal_entries', key, {
      kind: 'insert',
      payload: { id: ENTRY, title: 'a' },
    });
    await enqueue(db, 'journal_entries', key, {
      kind: 'update',
      baseRevision: 1,
      patch: { title: 'b' },
    });
    expect(await unsyncedCount(db)).toBe(1);
    expect((await nextDue(db, Date.now()))?.op).toEqual({
      kind: 'insert',
      payload: { id: ENTRY, title: 'b' },
    });

    await enqueue(db, 'journal_entries', key, { kind: 'delete', baseRevision: 1 });
    expect(await unsyncedCount(db)).toBe(0);
  });

  it('queues a new op beside an in-flight one instead of merging into it', async () => {
    const op = { kind: 'update', baseRevision: 1, patch: { title: 'a' } } as const;
    await enqueue(db, 'journal_entries', key, op);
    await markInFlight(db, (await nextDue(db, Date.now()))!.seq);
    await enqueue(db, 'journal_entries', key, { ...op, patch: { title: 'b' } });
    expect(await unsyncedCount(db)).toBe(2);
  });

  it('rebases the queued op and the local row on ack', async () => {
    await applyPulledPage(db, 'journal_entries', [serverEntry()], { txid: '100', seq: 10 });
    const op = { kind: 'update', baseRevision: 1, patch: { title: 'a' } } as const;
    await enqueue(db, 'journal_entries', key, op);
    const sent = (await nextDue(db, Date.now()))!;
    await markInFlight(db, sent.seq);
    await enqueue(db, 'journal_entries', key, { ...op, patch: { title: 'b' } });

    await ack(db, sent, 2);

    const next = await nextDue(db, Date.now());
    expect(next?.op).toEqual({ kind: 'update', baseRevision: 2, patch: { title: 'b' } });
    const row = await db.first<{ revision: number }>('SELECT revision FROM journal_entries');
    expect(row?.revision).toBe(2);
  });
});

describe('applyPulledPage', () => {
  it('stores rows and the cursor together', async () => {
    await applyPulledPage(db, 'journal_entries', [serverEntry()], { txid: '100', seq: 10 });
    const row = await db.first<{ title: string; is_favorite: number; content_json: string }>(
      'SELECT title, is_favorite, content_json FROM journal_entries',
    );
    expect(row).toEqual({
      title: 'Server title',
      is_favorite: 0,
      content_json: '{"type":"doc","content":[]}',
    });
    expect(await readCursor(db, 'journal_entries')).toEqual({ txid: '100', seq: 10 });
  });

  it('does not overwrite a row with a local change still queued', async () => {
    await applyPulledPage(db, 'journal_entries', [serverEntry()], { txid: '100', seq: 10 });
    await db.run("UPDATE journal_entries SET title = 'Local edit'");
    await enqueue(db, 'journal_entries', rowKey('journal_entries', { id: ENTRY }), {
      kind: 'update',
      baseRevision: 1,
      patch: { title: 'Local edit' },
    });

    await applyPulledPage(
      db,
      'journal_entries',
      [serverEntry({ title: 'Remote edit', revision: 2, change_txid: '200' })],
      { txid: '200', seq: 20 },
    );
    const row = await db.first<{ title: string }>('SELECT title FROM journal_entries');
    expect(row?.title).toBe('Local edit');
  });

  it('applies a tombstone only to rows older than the delete', async () => {
    const link = { entry_id: ENTRY, tag_id: 't1', user_id: USER, created_at: 'x' };
    // Re-tagged after the delete: stamp 300 > tombstone 250.
    await applyPulledPage(db, 'entry_tags', [{ ...link, change_txid: '300', change_seq: 30 }], {
      txid: '300',
      seq: 30,
    });
    const tombstone = {
      table_name: 'entry_tags',
      row_key: { entry_id: ENTRY, tag_id: 't1' },
      change_txid: '250',
      change_seq: 25,
    };
    await applyPulledPage(db, 'sync_tombstones', [tombstone], { txid: '250', seq: 25 });
    expect(await db.all('SELECT * FROM entry_tags')).toHaveLength(1);

    await applyPulledPage(
      db,
      'sync_tombstones',
      [{ ...tombstone, change_txid: '400', change_seq: 40 }],
      { txid: '400', seq: 40 },
    );
    expect(await db.all('SELECT * FROM entry_tags')).toHaveLength(0);
  });
});
