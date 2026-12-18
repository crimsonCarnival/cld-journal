import { createEntry, listEntries, migrate, type SqlDb } from '@journal/data';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import { beforeEach, describe, expect, it } from 'vitest';

import { createDbHost } from './db-host';
import { createWasmDb, type DbSend } from './wasm-db';

const ENTRY_ID = '00000000-0000-4000-8000-0000000000a1';

let db: SqlDb;

beforeEach(async () => {
  // The worker's message handler, called directly: same code, no Worker.
  const host = createDbHost(await sqlite3InitModule(), 'memory');
  let id = 0;
  const send: DbSend = async (req) => {
    const res = await host({ ...req, id: ++id });
    if (!res.ok) throw new Error(`SQLite error: ${res.code}`);
    return res.value;
  };
  await send({ op: 'open', filename: 'journal-test.db' });
  db = createWasmDb(send);
});

/** Resolves after pending timers and microtasks have run. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

describe('createWasmDb', () => {
  it('runs the shared migrations and entry repository', async () => {
    await migrate(db);
    await createEntry(db, {
      id: ENTRY_ID,
      journalAt: '2026-12-16T10:00:00Z',
      entryTimezone: 'UTC',
      title: 'Hello',
    });
    const entries = await listEntries(db);
    expect(entries.map((e) => e.id)).toEqual([ENTRY_ID]);
  });

  it('rolls back a failed transaction', async () => {
    await db.exec('CREATE TABLE t (v TEXT)');
    await expect(
      db.transaction(async (tx) => {
        await tx.run('INSERT INTO t (v) VALUES (?)', ['a']);
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await db.all('SELECT v FROM t')).toEqual([]);
  });

  it('queues outer writes until the transaction commits', async () => {
    await db.exec('CREATE TABLE t (v TEXT)');
    let open!: () => void;
    const gate = new Promise<void>((resolve) => (open = resolve));

    const tx = db.transaction(async (inner) => {
      await inner.run('INSERT INTO t (v) VALUES (?)', ['inside']);
      await gate;
    });
    await tick();
    let outerDone = false;
    const outer = db.run('INSERT INTO t (v) VALUES (?)', ['outside']).then(() => {
      outerDone = true;
    });
    await tick();
    expect(outerDone).toBe(false);

    open();
    await Promise.all([tx, outer]);
    const rows = await db.all<{ v: string }>('SELECT v FROM t ORDER BY rowid');
    expect(rows.map((r) => r.v)).toEqual(['inside', 'outside']);
  });

  it('runs a nested transaction inline', async () => {
    await db.exec('CREATE TABLE t (v TEXT)');
    await db.transaction((tx) =>
      tx.transaction((inner) => inner.run('INSERT INTO t (v) VALUES (?)', ['nested'])),
    );
    expect(await db.first<{ v: string }>('SELECT v FROM t')).toEqual({ v: 'nested' });
  });

  it('reports changed rows from run', async () => {
    await db.exec('CREATE TABLE t (v TEXT)');
    await db.run('INSERT INTO t (v) VALUES (?), (?)', ['a', 'b']);
    expect(await db.run('UPDATE t SET v = ?', ['c'])).toEqual({ changes: 2 });
    expect(await db.first('SELECT v FROM t WHERE v = ?', ['none'])).toBeNull();
  });

  it('returns errors as codes without the SQL message', async () => {
    const failure = await db
      .run('INSERT INTO missing_table (secret) VALUES (?)', ['x'])
      .catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).not.toContain('missing_table');
    expect((failure as Error).message).toMatch(/^SQLite error: SQLITE_/);
  });
});
