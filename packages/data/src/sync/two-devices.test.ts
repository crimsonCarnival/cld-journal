import { beforeEach, describe, expect, it } from 'vitest';

import { keepBoth, keepMyVersion, listConflicts } from '../storage/conflicts';
import {
  createEntry,
  deletePermanently,
  getEntry,
  listEntries,
  updateEntry,
} from '../storage/entries';
import { unsyncedCount } from '../storage/outbox';
import { migrate, rowKey, type LocalTable } from '../storage/schema';
import type { SqlDb } from '../storage/sql';
import { openTestDb } from '../storage/test-db';

import { runSync, type SyncApi } from './sync-engine';

// Two devices of one account syncing through an in-memory server that keeps
// the parts of the real contract the engine relies on: revisions on entries,
// conditional updates and deletes, change stamps, tombstones and the horizon.

type Row = Record<string, unknown>;
const ENTRY = '00000000-0000-4000-8000-0000000000e1';

function fakeServer() {
  let txid = 100;
  const tables = new Map<string, Map<string, Row>>();
  const tombstones: Row[] = [];
  const table = (name: string) => {
    if (!tables.has(name)) tables.set(name, new Map());
    return tables.get(name)!;
  };
  const stamp = () => ({ change_txid: String(++txid), change_seq: 1 });
  /** Faults to inject: the next call of that method fails like the network would. */
  const faults: Partial<Record<'applyThenLose' | 'offline', boolean>> = {};

  const write = <T>(apply: () => T): Promise<T> => {
    if (faults.offline) return Promise.reject(new Error('offline'));
    const result = apply();
    if (faults.applyThenLose) {
      // The server committed, but the response never reached the device.
      faults.applyThenLose = false;
      return Promise.reject(new Error('connection lost'));
    }
    return Promise.resolve(result);
  };

  const api: SyncApi = {
    horizon: () =>
      faults.offline ? Promise.reject(new Error('offline')) : Promise.resolve(String(txid + 1)),
    pullPage: (name, after, horizon) => {
      const newer = (r: Row) => {
        const t = BigInt(r.change_txid as string);
        const a = BigInt(after.txid);
        return (t > a || (t === a && (r.change_seq as number) > after.seq)) && t < BigInt(horizon);
      };
      const rows = (name === 'sync_tombstones' ? tombstones : [...table(name).values()])
        .filter(newer)
        .map((r) => ({ ...r }));
      const last = rows.at(-1);
      return Promise.resolve({
        rows,
        has_more: false,
        next_txid: last ? (last.change_txid as string) : after.txid,
        next_seq: last ? (last.change_seq as number) : after.seq,
      });
    },
    insert: (name, payload) =>
      write(() => {
        const key = rowKey(name, payload);
        if (table(name).has(key)) return { error: { code: '23505', status: 409 } };
        const now = new Date().toISOString();
        const row: Row = { created_at: now, updated_at: now, ...payload, ...stamp() };
        if (name === 'journal_entries') {
          row.revision = 1;
          row.entry_date = (payload.journal_at as string).slice(0, 10);
        }
        table(name).set(key, row);
        return { error: null };
      }),
    update: (name, key, base, patch) =>
      write(() => {
        const k = rowKey(name, key);
        const row = table(name).get(k);
        if (!row || (base !== null && row.revision !== base)) {
          return { matched: false, revision: null, error: null };
        }
        const revision = name === 'journal_entries' ? (row.revision as number) + 1 : null;
        table(name).set(k, {
          ...row,
          ...patch,
          updated_at: new Date().toISOString(),
          ...stamp(),
          ...(revision && { revision }),
        });
        return { matched: true, revision, error: null };
      }),
    remove: (name, key, base) =>
      write(() => {
        const k = rowKey(name, key);
        const row = table(name).get(k);
        if (!row || (base !== null && row.revision !== base))
          return { matched: false, error: null };
        table(name).delete(k);
        tombstones.push({ table_name: name, row_key: key, ...stamp() });
        return { matched: true, error: null };
      }),
    fetchRow: (name, key) => Promise.resolve(table(name).get(rowKey(name, key)) ?? null),
  };
  const rows = (name: LocalTable) => [...table(name).values()];
  return { api, faults, rows };
}

let server: ReturnType<typeof fakeServer>;
let phone: SqlDb;
let tablet: SqlDb;
const sync = (db: SqlDb) => runSync(db, server.api);
const titles = async (db: SqlDb) => (await listEntries(db)).map((e) => e.title).sort();

beforeEach(async () => {
  server = fakeServer();
  phone = openTestDb();
  tablet = openTestDb();
  await migrate(phone);
  await migrate(tablet);
  await createEntry(phone, {
    id: ENTRY,
    journalAt: '2026-12-16T10:00:00Z',
    entryTimezone: 'UTC',
    title: 'First',
  });
  await sync(phone);
  await sync(tablet);
});

describe('two devices', () => {
  it('an entry written on one device reaches the other', async () => {
    expect(await titles(tablet)).toEqual(['First']);
    await updateEntry(tablet, ENTRY, { title: 'Edited on tablet' });
    await sync(tablet);
    await sync(phone);
    expect((await getEntry(phone, ENTRY))?.title).toBe('Edited on tablet');
  });

  it('concurrent edits keep both versions until the user chooses', async () => {
    await updateEntry(phone, ENTRY, { title: 'Phone' });
    await updateEntry(tablet, ENTRY, { title: 'Tablet' });
    await sync(phone);
    const result = await sync(tablet);

    expect(result.conflicts).toBe(1);
    expect((await getEntry(tablet, ENTRY))?.title).toBe('Phone');
    const [conflict] = await listConflicts(tablet);
    expect(conflict).toMatchObject({ mine: { title: 'Tablet' }, server: { title: 'Phone' } });

    await keepBoth(tablet, conflict!.id, () => '00000000-0000-4000-8000-0000000000c1');
    await sync(tablet);
    await sync(phone);
    expect(await titles(phone)).toEqual(['Phone', 'Tablet']);
    expect(await titles(tablet)).toEqual(['Phone', 'Tablet']);
  });

  it('choosing my version wins on every device', async () => {
    await updateEntry(phone, ENTRY, { title: 'Phone' });
    await updateEntry(tablet, ENTRY, { title: 'Tablet' });
    await sync(phone);
    await sync(tablet);
    const [conflict] = await listConflicts(tablet);
    await keepMyVersion(tablet, conflict!.id, () => 'unused');
    await sync(tablet);
    await sync(phone);
    expect(await titles(phone)).toEqual(['Tablet']);
    expect(await listConflicts(phone)).toEqual([]);
  });

  it('an edit to an entry deleted elsewhere can be restored', async () => {
    await deletePermanently(phone, ENTRY);
    await sync(phone);
    await updateEntry(tablet, ENTRY, { title: 'Still writing' });
    await sync(tablet);

    const [conflict] = await listConflicts(tablet);
    expect(conflict).toMatchObject({ server: null, mine: { title: 'Still writing' } });
    await keepMyVersion(tablet, conflict!.id, () => '00000000-0000-4000-8000-0000000000c2');
    await sync(tablet);
    await sync(phone);
    expect(await titles(phone)).toEqual(['Still writing']);
  });

  it('a delete pulled from the other device removes the entry', async () => {
    await deletePermanently(phone, ENTRY);
    await sync(phone);
    await sync(tablet);
    expect(await getEntry(tablet, ENTRY)).toBeNull();
  });
});

describe('interrupted networks', () => {
  it('an update applied but never acknowledged is not a conflict on retry', async () => {
    await updateEntry(phone, ENTRY, { title: 'Sent once' });
    server.faults.applyThenLose = true;
    await expect(sync(phone)).rejects.toThrow('connection lost');
    // Restart: a new sync from the same database.
    const result = await sync(phone);
    expect(result.conflicts).toBe(0);
    expect(await unsyncedCount(phone)).toBe(0);
    expect(server.rows('journal_entries').map((r) => r.title)).toEqual(['Sent once']);
  });

  it('an insert applied but never acknowledged is not duplicated', async () => {
    await createEntry(phone, {
      id: '00000000-0000-4000-8000-0000000000e2',
      journalAt: '2026-12-16T12:00:00Z',
      entryTimezone: 'UTC',
      title: 'Second',
    });
    server.faults.applyThenLose = true;
    await expect(sync(phone)).rejects.toThrow();
    await sync(phone);
    expect(server.rows('journal_entries')).toHaveLength(2);
    expect(await unsyncedCount(phone)).toBe(0);
  });

  it('offline changes wait in the outbox and go out when the network returns', async () => {
    server.faults.offline = true;
    await updateEntry(phone, ENTRY, { title: 'Written offline' });
    await expect(sync(phone)).rejects.toThrow('offline');
    expect(await unsyncedCount(phone)).toBe(1);

    server.faults.offline = false;
    await sync(phone);
    await sync(tablet);
    expect((await getEntry(tablet, ENTRY))?.title).toBe('Written offline');
  });
});
