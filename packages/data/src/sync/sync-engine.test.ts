import { beforeEach, describe, expect, it } from 'vitest';

import { enqueue, unsyncedCount } from '../storage/outbox';
import { migrate, rowKey } from '../storage/schema';
import type { SqlDb } from '../storage/sql';
import { openTestDb } from '../storage/test-db';

import { push, runSync, type SyncApi } from './sync-engine';

const ENTRY = '00000000-0000-4000-8000-0000000000e1';
const key = rowKey('journal_entries', { id: ENTRY });

type Row = Record<string, unknown>;

/** In-memory stand-in for the server: one journal_entries table with revisions. */
function fakeServer() {
  const rows = new Map<string, Row>();
  let failNext: { code?: string; status?: number } | null = null;
  const api: SyncApi = {
    horizon: () => Promise.resolve('1000'),
    pullPage: () => Promise.resolve({ rows: [], has_more: false, next_txid: '0', next_seq: 0 }),
    insert: (_table, payload) => {
      if (failNext) {
        const error = failNext;
        failNext = null;
        return Promise.resolve({ error });
      }
      const id = payload.id as string;
      if (rows.has(id)) return Promise.resolve({ error: { code: '23505', status: 409 } });
      rows.set(id, { ...payload, revision: 1 });
      return Promise.resolve({ error: null });
    },
    update: (_table, k, base, patch) => {
      const row = rows.get(k.id as string);
      if (!row || (base !== null && row.revision !== base)) {
        return Promise.resolve({ matched: false, revision: null, error: null });
      }
      const revision = (row.revision as number) + 1;
      rows.set(k.id as string, { ...row, ...patch, revision });
      return Promise.resolve({ matched: true, revision, error: null });
    },
    remove: (_table, k) => Promise.resolve({ matched: rows.delete(k.id as string), error: null }),
    fetchRow: (_table, k) => Promise.resolve(rows.get(k.id as string) ?? null),
  };
  return {
    rows,
    api,
    failOnce: (error: { code?: string; status?: number }) => {
      failNext = error;
    },
  };
}

let db: SqlDb;
beforeEach(async () => {
  db = openTestDb();
  await migrate(db);
});

describe('push', () => {
  it('applies queued ops in order and empties the outbox', async () => {
    const server = fakeServer();
    await enqueue(db, 'journal_entries', key, {
      kind: 'insert',
      payload: { id: ENTRY, title: 'a' },
    });
    await runSync(db, server.api);

    expect(server.rows.get(ENTRY)).toMatchObject({ title: 'a', revision: 1 });
    expect(await unsyncedCount(db)).toBe(0);
  });

  it('treats a re-sent insert the server already has as done', async () => {
    const server = fakeServer();
    server.rows.set(ENTRY, { id: ENTRY, revision: 1 });
    await enqueue(db, 'journal_entries', key, { kind: 'insert', payload: { id: ENTRY } });
    expect(await push(db, server.api)).toEqual({ pushed: 1, conflicts: 0 });
  });

  it('keeps the op and stops on a transient failure', async () => {
    const server = fakeServer();
    server.failOnce({ status: 503 });
    await enqueue(db, 'journal_entries', key, { kind: 'insert', payload: { id: ENTRY } });

    expect(await push(db, server.api)).toEqual({ pushed: 0, conflicts: 0 });
    expect(await unsyncedCount(db)).toBe(1);
  });

  it('recognises an update it already applied before a crash', async () => {
    const server = fakeServer();
    // Server is at revision 2 because THIS op was applied, but never acked.
    server.rows.set(ENTRY, { id: ENTRY, title: 'mine', revision: 2 });
    await enqueue(db, 'journal_entries', key, {
      kind: 'update',
      baseRevision: 1,
      patch: { title: 'mine' },
    });

    expect(await push(db, server.api)).toEqual({ pushed: 1, conflicts: 0 });
    expect(await db.all('SELECT * FROM conflicts')).toHaveLength(0);
  });

  it('keeps both versions when another device edited first', async () => {
    const server = fakeServer();
    server.rows.set(ENTRY, {
      id: ENTRY,
      title: 'theirs',
      content_json: { type: 'doc' },
      content_text: '',
      content_schema_version: 1,
      is_favorite: false,
      mood: null,
      deleted_at: null,
      journal_at: '2026-12-09T10:00:00Z',
      entry_timezone: 'UTC',
      entry_date: '2026-12-09',
      created_at: '2026-12-09T10:00:00Z',
      updated_at: '2026-12-09T11:00:00Z',
      revision: 2,
      change_txid: '200',
      change_seq: 20,
    });
    await db.run(
      `INSERT INTO journal_entries (id, title, content_json, journal_at, entry_timezone,
         entry_date, created_at, updated_at, revision)
       VALUES (?, 'mine', '{}', 'x', 'UTC', '2026-12-09', 'x', 'x', 1)`,
      [ENTRY],
    );
    await enqueue(db, 'journal_entries', key, {
      kind: 'update',
      baseRevision: 1,
      patch: { title: 'mine' },
    });

    expect(await push(db, server.api)).toEqual({ pushed: 0, conflicts: 1 });

    const conflict = await db.first<{ local_json: string; server_json: string }>(
      'SELECT local_json, server_json FROM conflicts',
    );
    expect(JSON.parse(conflict!.local_json)).toMatchObject({ title: 'mine' });
    expect(JSON.parse(conflict!.server_json)).toMatchObject({ title: 'theirs' });
    // The server version is now the live row; nothing was overwritten on the server.
    const live = await db.first<{ title: string }>('SELECT title FROM journal_entries');
    expect(live?.title).toBe('theirs');
    expect(server.rows.get(ENTRY)?.title).toBe('theirs');
  });
});
