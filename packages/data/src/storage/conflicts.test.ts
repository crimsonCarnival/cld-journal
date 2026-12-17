import { beforeEach, describe, expect, it } from 'vitest';

import {
  conflictCount,
  discardRefused,
  keepBoth,
  keepMyVersion,
  keepServerVersion,
  listConflicts,
  listRefused,
  refusedCount,
  retryRefused,
} from './conflicts';
import { createEntry, getEntry, listEntries } from './entries';
import { nextDue } from './outbox';
import { migrate } from './schema';
import type { SqlDb } from './sql';
import { openTestDb } from './test-db';

const ENTRY = '00000000-0000-4000-8000-0000000000e1';
const COPY = '00000000-0000-4000-8000-0000000000c1';
const newId = () => COPY;

let db: SqlDb;
beforeEach(async () => {
  db = openTestDb();
  await migrate(db);
  await createEntry(db, {
    id: ENTRY,
    journalAt: '2026-12-16T10:00:00Z',
    entryTimezone: 'UTC',
    title: 'Mine',
  });
});

const ops = () =>
  db.all<{ table_name: string; op: string }>('SELECT table_name, op FROM outbox ORDER BY seq');

/**
 * What the sync engine leaves behind after losing a race: this device's row
 * saved as the copy, the server's row live, the losing op gone.
 */
async function loseRace(server: 'edited' | 'gone' = 'edited') {
  const local = await db.first<Record<string, unknown>>('SELECT * FROM journal_entries');
  const serverRow =
    server === 'edited'
      ? { ...local, title: 'Theirs', content_json: { type: 'doc', content: [] }, revision: 3 }
      : null;
  await db.run(
    'INSERT INTO conflicts (table_name, row_key, local_json, server_json, created_at) VALUES (?, ?, ?, ?, ?)',
    [
      'journal_entries',
      JSON.stringify([ENTRY]),
      JSON.stringify(local),
      serverRow ? JSON.stringify(serverRow) : null,
      '2026-12-16T11:00:00Z',
    ],
  );
  await db.run('DELETE FROM outbox');
  if (serverRow) await db.run("UPDATE journal_entries SET title = 'Theirs', revision = 3");
}

describe('conflicts', () => {
  it('lists both versions of an entry', async () => {
    await loseRace();
    expect(await conflictCount(db)).toBe(1);
    const [conflict] = await listConflicts(db);
    expect(conflict).toMatchObject({
      kind: 'entry',
      entryId: ENTRY,
      mine: { title: 'Mine' },
      server: { title: 'Theirs' },
    });
  });

  it('keeping the server version only drops the copy', async () => {
    await loseRace();
    const [conflict] = await listConflicts(db);
    await keepServerVersion(db, conflict!.id);
    expect(await conflictCount(db)).toBe(0);
    expect((await getEntry(db, ENTRY))?.title).toBe('Theirs');
    expect(await ops()).toEqual([]);
  });

  it('keeping my version writes it over the server one, based on its revision', async () => {
    await loseRace();
    const [conflict] = await listConflicts(db);
    await keepMyVersion(db, conflict!.id, newId);
    expect((await getEntry(db, ENTRY))?.title).toBe('Mine');
    const op = JSON.parse((await ops())[0]!.op) as { kind: string; baseRevision: number };
    expect(op).toMatchObject({ kind: 'update', baseRevision: 3 });
    expect(await conflictCount(db)).toBe(0);
  });

  it('keeping both makes my version a separate entry', async () => {
    await loseRace();
    const [conflict] = await listConflicts(db);
    await keepBoth(db, conflict!.id, newId);
    expect((await getEntry(db, ENTRY))?.title).toBe('Theirs');
    expect((await getEntry(db, COPY))?.title).toBe('Mine');
    expect((await ops()).map((o) => JSON.parse(o.op).kind)).toEqual(['insert']);
  });

  it('re-creates my version when the server deleted the entry', async () => {
    await loseRace('gone');
    await db.run('DELETE FROM journal_entries');
    const [conflict] = await listConflicts(db);
    expect(conflict).toMatchObject({ server: null, mine: { title: 'Mine' } });
    await keepMyVersion(db, conflict!.id, newId);
    expect((await listEntries(db)).map((e) => e.title)).toEqual(['Mine']);
  });

  it('a deletion made here can be confirmed or undone', async () => {
    // Deleted here for good; the server had a newer edit.
    await db.run(
      'INSERT INTO conflicts (table_name, row_key, local_json, server_json, created_at) VALUES (?, ?, ?, ?, ?)',
      [
        'journal_entries',
        JSON.stringify([ENTRY]),
        JSON.stringify({ kind: 'delete', baseRevision: 1 }),
        JSON.stringify({ id: ENTRY, title: 'Mine', journal_at: 'x', entry_timezone: 'UTC' }),
        'x',
      ],
    );
    await db.run('DELETE FROM outbox');
    const [conflict] = await listConflicts(db);
    expect(conflict).toMatchObject({ mine: null });
    await keepMyVersion(db, conflict!.id, newId);
    expect(await getEntry(db, ENTRY)).toBeNull();
  });

  it('shows changes to other tables as dismissible only', async () => {
    await db.run(
      "INSERT INTO conflicts (table_name, row_key, local_json, created_at) VALUES ('tags', '[\"t\"]', '{}', 'x')",
    );
    expect(await listConflicts(db)).toEqual([
      { id: expect.any(Number), kind: 'other', table: 'tags', createdAt: 'x' },
    ]);
  });
});

describe('refused changes', () => {
  const refuse = () => db.run("UPDATE outbox SET last_error = 'rejected'");

  it('lists and retries them', async () => {
    await refuse();
    expect(await nextDue(db, Date.now())).toBeNull();
    expect(await listRefused(db)).toEqual([
      { seq: expect.any(Number), table: 'journal_entries', kind: 'insert', entryId: ENTRY },
    ]);
    await retryRefused(db);
    expect(await refusedCount(db)).toBe(0);
    expect(await nextDue(db, Date.now())).not.toBeNull();
  });

  it('discarding a refused insert removes the row the server never had', async () => {
    await db.run(
      "INSERT INTO sync_cursors (table_name, txid, seq) VALUES ('journal_entries', '9', 9)",
    );
    await refuse();
    const [refused] = await listRefused(db);
    await discardRefused(db, refused!.seq);
    expect(await getEntry(db, ENTRY)).toBeNull();
    expect(await ops()).toEqual([]);
    // The table is pulled again from the start, restoring server values.
    expect(await db.first('SELECT * FROM sync_cursors')).toBeNull();
  });
});
