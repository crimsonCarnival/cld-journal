import type { RichTextDoc } from '@journal/core';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  createEntry,
  daySummaries,
  deletePermanently,
  getEntry,
  listEntries,
  moveToTrash,
  restoreFromTrash,
  updateEntry,
} from './entries';
import { nextDue, unsyncedCount } from './outbox';
import { migrate } from './schema';
import { createTag, setEntryTags, tagsForEntries } from './tags';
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

describe('content schema version (ADR 0002)', () => {
  const base = { id: id(1), journalAt: '2026-12-09T10:00:00Z', entryTimezone: 'UTC' };
  const withPhoto: RichTextDoc = {
    type: 'doc',
    content: [{ type: 'image', attrs: { src: `attachment:${id(9)}` } }],
  };
  const version = async () =>
    (await db.first<{ v: number }>('SELECT content_schema_version AS v FROM journal_entries'))?.v;

  it('stores 1 without photos and 2 with one, both locally and in the queued op', async () => {
    await createEntry(db, { ...base, contentJson: doc('a') });
    expect(await version()).toBe(1);
    await db.run('DELETE FROM outbox');
    await updateEntry(db, base.id, { contentJson: withPhoto });
    expect(await version()).toBe(2);
    expect((await nextDue(db, Date.now()))?.op).toMatchObject({
      patch: { content_schema_version: 2 },
    });
  });

  it('opens an entry from a newer app version read-only and keeps it out of blank cleanup', async () => {
    await createEntry(db, base);
    expect((await getEntry(db, base.id))?.readOnly).toBe(false);
    await db.run('UPDATE journal_entries SET content_schema_version = 3');
    expect((await getEntry(db, base.id))?.readOnly).toBe(true);
    await moveToTrash(db, base.id);
    expect((await getEntry(db, base.id))?.deletedAt).toBeTruthy();
  });
});

describe('trash', () => {
  const blank = { id: id(1), journalAt: '2026-12-09T10:00:00Z', entryTimezone: 'UTC' };
  it('discards a blank local draft and cancels the insert', async () => {
    await createEntry(db, { ...blank, title: ' ', contentJson: doc('  ') });
    await moveToTrash(db, blank.id);
    expect(await getEntry(db, blank.id)).toBeNull();
    expect(await unsyncedCount(db)).toBe(0);
  });
  it('queues a revision-checked delete for a synced blank', async () => {
    await createEntry(db, blank);
    await db.run('DELETE FROM outbox');
    await moveToTrash(db, blank.id);
    expect((await nextDue(db, Date.now()))?.op).toMatchObject({ kind: 'delete', baseRevision: 1 });
  });
  it.each([{ mood: 3 as const }, { isFavorite: true }, { contentJson: doc('hello') }])(
    'keeps meaningful entries recoverable',
    async (patch) => {
      await createEntry(db, { ...blank, ...patch });
      await moveToTrash(db, blank.id);
      expect((await getEntry(db, blank.id))?.deletedAt).toBeTruthy();
    },
  );
  it('protects unreadable content', async () => {
    await createEntry(db, blank);
    await db.run("UPDATE journal_entries SET content_json = 'bad'");
    await moveToTrash(db, blank.id);
    expect((await getEntry(db, blank.id))?.deletedAt).toBeTruthy();
  });

  it('moves to trash, restores and deletes permanently', async () => {
    await createEntry(db, {
      title: 'Title',
      id: id(1),
      journalAt: '2026-12-09T10:00:00Z',
      entryTimezone: 'UTC',
    });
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
  it('carries a styled preview of the text, and none for unreadable JSON', async () => {
    await createEntry(db, {
      id: id(1),
      journalAt: '2026-12-09T10:00:00Z',
      entryTimezone: 'UTC',
      contentJson: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'hi', marks: [{ type: 'bold' }] }] },
        ],
      },
    });
    expect((await listEntries(db))[0]?.preview).toEqual([
      { kind: 'paragraph', runs: [{ text: 'hi', bold: true }] },
    ]);
    await db.run("UPDATE journal_entries SET content_json = 'bad'");
    expect((await listEntries(db))[0]?.preview).toEqual([]);
  });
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

  it('pages oldest first without skipping', async () => {
    for (let n = 1; n <= 3; n++) {
      await createEntry(db, {
        id: id(n),
        journalAt: `2026-12-0${n}T10:00:00Z`,
        entryTimezone: 'UTC',
      });
    }
    const first = await listEntries(db, { order: 'asc', limit: 2 });
    const second = await listEntries(db, { order: 'asc', limit: 2, after: first.at(-1) });
    expect([...first, ...second].map((e) => e.id)).toEqual([id(1), id(2), id(3)]);
  });

  it('combines mood, date and tag filters (every tag must match)', async () => {
    const make = (n: number, day: string, mood: 1 | 2 | 3 | 4 | 5) =>
      createEntry(db, { id: id(n), journalAt: `${day}T10:00:00Z`, entryTimezone: 'UTC', mood });
    await make(1, '2026-12-01', 5);
    await make(2, '2026-12-05', 4);
    await make(3, '2026-12-09', 4);
    await make(4, '2026-12-20', 1);
    await createTag(db, { id: id(100), name: 'work' });
    await createTag(db, { id: id(101), name: 'travel' });
    await setEntryTags(db, id(2), [id(100), id(101)]);
    await setEntryTags(db, id(3), [id(100)]);

    const ids = async (options: Parameters<typeof listEntries>[1]) =>
      (await listEntries(db, options)).map((e) => e.id);

    expect(await ids({ moods: [4, 5] })).toEqual([id(3), id(2), id(1)]);
    expect(await ids({ fromDate: '2026-12-05', toDate: '2026-12-09' })).toEqual([id(3), id(2)]);
    expect(await ids({ tagIds: [id(100)] })).toEqual([id(3), id(2)]);
    expect(await ids({ tagIds: [id(100), id(101)] })).toEqual([id(2)]);
    expect(await ids({ moods: [4], tagIds: [id(101)], fromDate: '2026-12-06' })).toEqual([]);
  });

  it('loads the tags of a page of entries in one query', async () => {
    await createEntry(db, { id: id(1), journalAt: '2026-12-09T10:00:00Z', entryTimezone: 'UTC' });
    await createTag(db, { id: id(100), name: 'Work' });
    await setEntryTags(db, id(1), [id(100)]);
    const tags = await tagsForEntries(db, [id(1), id(2)]);
    expect(tags.get(id(1))?.map((t) => t.name)).toEqual(['Work']);
    expect(tags.get(id(2))).toBeUndefined();
  });

  it('summarises days for the calendar with the latest mood, not an average', async () => {
    const make = (n: number, at: string, mood: 1 | 5 | null) =>
      createEntry(db, { id: id(n), journalAt: at, entryTimezone: 'UTC', mood });
    await make(1, '2026-12-09T08:00:00Z', 1);
    await make(2, '2026-12-09T20:00:00Z', 5);
    await make(3, '2026-12-09T22:00:00Z', null); // latest, but no mood
    await make(4, '2026-12-10T10:00:00Z', null);
    await make(5, '2026-12-11T10:00:00Z', 1);
    await moveToTrash(db, id(5));

    const days = await daySummaries(db, '2026-12-01', '2026-12-31');
    expect(days.get('2026-12-09')).toEqual({ date: '2026-12-09', count: 3, latestMood: 5 });
    expect(days.get('2026-12-10')?.latestMood).toBeNull();
    expect(days.has('2026-12-11')).toBe(false);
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
