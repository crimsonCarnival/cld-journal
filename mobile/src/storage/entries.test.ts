import type { RichTextDoc } from '@journal/core';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  createEntry,
  deletePermanently,
  getEntry,
  listEntries,
  moveToTrash,
  restoreFromTrash,
  updateEntry,
} from './entries';
import { nextDue, unsyncedCount } from './outbox';
import { migrate } from './schema';
import type { SqlDb } from './sql';
import { openTestDb } from './test-db';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const doc = (text: string): RichTextDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

let db: SqlDb;
beforeEach(async () => {
  db = openTestDb();
  await migrate(db);
});

describe('createEntry', () => {
  it('stores the entry with derived fields and queues one insert', async () => {
    await createEntry(db, {
      id: id(1),
      // 23:30 in Mexico City is already the next day in UTC.
      journalAt: '2026-12-09T23:30:00-06:00',
      entryTimezone: 'America/Mexico_City',
      contentJson: doc('Hola'),
    });

    const entry = await getEntry(db, id(1));
    expect(entry).toMatchObject({
      contentText: 'Hola',
      journalAt: '2026-12-10T05:30:00.000Z',
      entryDate: '2026-12-09',
      revision: 1,
      isFavorite: false,
      droppedContent: 0,
    });

    const op = (await nextDue(db, Date.now()))?.op;
    expect(op?.kind).toBe('insert');
    // Server-controlled columns are never sent.
    expect(op && 'payload' in op ? Object.keys(op.payload) : []).not.toContain('entry_date');
  });
});

describe('updateEntry', () => {
  it('folds edits to an unsynced entry into its insert', async () => {
    await createEntry(db, { id: id(1), journalAt: '2026-12-09T10:00:00Z', entryTimezone: 'UTC' });
    await updateEntry(db, id(1), { contentJson: doc('typed'), title: 'T' });

    expect(await unsyncedCount(db)).toBe(1);
    const op = (await nextDue(db, Date.now()))?.op;
    expect(op).toMatchObject({
      kind: 'insert',
      payload: { title: 'T', content_text: 'typed', content_json: doc('typed') },
    });
  });

  it('recomputes the local date when the time zone changes', async () => {
    await createEntry(db, { id: id(1), journalAt: '2026-12-10T02:00:00Z', entryTimezone: 'UTC' });
    await updateEntry(db, id(1), { entryTimezone: 'America/Los_Angeles' });
    expect((await getEntry(db, id(1)))?.entryDate).toBe('2026-12-09');
  });

  it('queues an update against the current revision for a synced entry', async () => {
    await createEntry(db, { id: id(1), journalAt: '2026-12-09T10:00:00Z', entryTimezone: 'UTC' });
    await db.run('DELETE FROM outbox'); // pretend the insert was pushed
    await db.run('UPDATE journal_entries SET revision = 4');

    await updateEntry(db, id(1), { isFavorite: true });
    expect((await nextDue(db, Date.now()))?.op).toEqual({
      kind: 'update',
      baseRevision: 4,
      patch: { is_favorite: true },
    });
  });
});

describe('trash', () => {
  it('moves to trash, restores and deletes permanently', async () => {
    await createEntry(db, { id: id(1), journalAt: '2026-12-09T10:00:00Z', entryTimezone: 'UTC' });
    await moveToTrash(db, id(1));
    expect(await listEntries(db)).toHaveLength(0);
    expect(await listEntries(db, { trashed: true })).toHaveLength(1);

    await restoreFromTrash(db, id(1));
    expect(await listEntries(db)).toHaveLength(1);

    await deletePermanently(db, id(1));
    expect(await getEntry(db, id(1))).toBeNull();
    // Never reached the server: insert + delete cancel out.
    expect(await unsyncedCount(db)).toBe(0);
  });
});

describe('listEntries', () => {
  it('pages newest first without skipping entries that share a timestamp', async () => {
    for (let n = 1; n <= 5; n++) {
      await createEntry(db, {
        id: id(n),
        journalAt: n <= 2 ? '2026-12-09T10:00:00Z' : `2026-12-0${n}T10:00:00Z`,
        entryTimezone: 'UTC',
      });
    }
    const first = await listEntries(db, { limit: 2 });
    const second = await listEntries(db, { limit: 2, after: first.at(-1) });
    const third = await listEntries(db, { limit: 2, after: second.at(-1) });

    expect([...first, ...second, ...third].map((e) => e.id)).toEqual([
      id(2),
      id(1),
      id(5),
      id(4),
      id(3),
    ]);
  });

  it('filters favorites', async () => {
    await createEntry(db, { id: id(1), journalAt: '2026-12-09T10:00:00Z', entryTimezone: 'UTC' });
    await createEntry(db, {
      id: id(2),
      journalAt: '2026-12-09T11:00:00Z',
      entryTimezone: 'UTC',
      isFavorite: true,
    });
    expect((await listEntries(db, { favoritesOnly: true })).map((e) => e.id)).toEqual([id(2)]);
  });
});
