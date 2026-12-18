import { beforeEach, describe, expect, it } from 'vitest';

import { emotionCounts, getEntryEmotions, setEntryEmotions } from './emotions';
import { createEntry, deletePermanently, moodCounts, moveToTrash, updateEntry } from './entries';
import { migrate } from './schema';
import type { SqlDb } from './sql';
import {
  createTag,
  deleteTag,
  getEntryTags,
  listTags,
  renameTag,
  setEntryTags,
  TagNameTakenError,
} from './tags';
import { openTestDb } from './test-db';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const entry = (n: number) =>
  createEntry(db, { id: id(n), journalAt: '2026-12-09T10:00:00Z', entryTimezone: 'UTC' });

/** Queued ops as [table, kind] pairs, oldest first. */
const queued = async () =>
  (
    await db.all<{ table_name: string; op: string }>(
      'SELECT table_name, op FROM outbox ORDER BY seq',
    )
  ).map((r) => [r.table_name, (JSON.parse(r.op) as { kind: string }).kind]);

/** Pretend everything queued so far reached the server. */
const synced = () => db.run('DELETE FROM outbox');

let db: SqlDb;
beforeEach(async () => {
  db = openTestDb();
  await migrate(db);
});

describe('tags', () => {
  it('reuses a live tag with the same name instead of duplicating it', async () => {
    const first = await createTag(db, { id: id(100), name: '  Viaje  a México ' });
    const again = await createTag(db, { id: id(101), name: 'viaje a méxico' });

    expect(first).toMatchObject({ name: 'Viaje a México', normalizedName: 'viaje a méxico' });
    expect(again.id).toBe(id(100));
    expect(await queued()).toEqual([['tags', 'insert']]);
  });

  it('never sends normalized_name: the server computes it', async () => {
    await createTag(db, { id: id(100), name: 'Work' });
    const op = await db.first<{ op: string }>('SELECT op FROM outbox');
    expect(JSON.parse(op!.op)).toEqual({
      kind: 'insert',
      payload: { id: id(100), name: 'Work', color: null },
    });
  });

  it('refuses a rename onto another live tag but allows recasing itself', async () => {
    await createTag(db, { id: id(100), name: 'work' });
    await createTag(db, { id: id(101), name: 'home' });

    await expect(renameTag(db, id(101), 'WORK')).rejects.toBeInstanceOf(TagNameTakenError);
    await renameTag(db, id(100), 'Work');
    expect((await listTags(db)).map((t) => t.name)).toEqual(['home', 'Work']);
  });

  it('rejects invalid names and colors', async () => {
    await expect(createTag(db, { id: id(100), name: '   ' })).rejects.toThrow();
    await expect(createTag(db, { id: id(100), name: 'x', color: 'red' })).rejects.toThrow();
  });

  it('deleting a tag removes it from entries but keeps the entries, and frees the name', async () => {
    await entry(1);
    await createTag(db, { id: id(100), name: 'work' });
    await setEntryTags(db, id(1), [id(100)]);
    await synced();

    await deleteTag(db, id(100));
    expect(await getEntryTags(db, id(1))).toEqual([]);
    expect(await db.first('SELECT id FROM journal_entries WHERE id = ?', [id(1)])).toBeTruthy();
    expect(await queued()).toEqual([
      ['entry_tags', 'delete'],
      ['tags', 'update'],
    ]);

    const recreated = await createTag(db, { id: id(101), name: 'Work' });
    expect(recreated.id).toBe(id(101));
  });
});

describe('setEntryTags', () => {
  it('adds and removes only the differences', async () => {
    await entry(1);
    for (const n of [100, 101, 102]) await createTag(db, { id: id(n), name: `t${n}` });
    await setEntryTags(db, id(1), [id(100), id(101)]);
    await synced();

    await setEntryTags(db, id(1), [id(101), id(102)]);
    expect((await getEntryTags(db, id(1))).map((t) => t.id)).toEqual([id(101), id(102)]);
    expect(await queued()).toEqual([
      ['entry_tags', 'delete'],
      ['entry_tags', 'insert'],
    ]);
  });

  it('counts only entries that are not in the trash', async () => {
    await entry(1);
    await entry(2);
    await createTag(db, { id: id(100), name: 'work' });
    await setEntryTags(db, id(1), [id(100)]);
    await setEntryTags(db, id(2), [id(100)]);
    await moveToTrash(db, id(2));
    expect((await listTags(db))[0]?.entryCount).toBe(1);
  });
});

describe('setEntryEmotions', () => {
  it('stores emotions by stable id and returns them in canonical order', async () => {
    await entry(1);
    await setEntryEmotions(db, id(1), ['tired', 'happy']);
    expect(await getEntryEmotions(db, id(1))).toEqual(['happy', 'tired']);
    expect(
      (await db.all<{ emotion_id: number }>('SELECT emotion_id FROM entry_emotions')).map(
        (r) => r.emotion_id,
      ),
    ).toEqual([1, 11]);
  });

  it('keeps emotions added by a newer app version', async () => {
    await entry(1);
    await db.run(
      "INSERT INTO entry_emotions (entry_id, emotion_id, created_at) VALUES (?, 99, '2026-12-09')",
      [id(1)],
    );
    await setEntryEmotions(db, id(1), []);
    expect(
      await db.first('SELECT emotion_id FROM entry_emotions WHERE emotion_id = 99'),
    ).toBeTruthy();
  });
});

describe('mood and emotion counts', () => {
  it('counts live entries only, most used emotion first, unknown ids skipped', async () => {
    for (const n of [1, 2, 3]) await entry(n);
    await updateEntry(db, id(1), { mood: 5 });
    await updateEntry(db, id(2), { mood: 5 });
    await updateEntry(db, id(3), { mood: 2 });
    await setEntryEmotions(db, id(1), ['calm']);
    await setEntryEmotions(db, id(2), ['calm', 'happy']);
    await setEntryEmotions(db, id(3), ['happy', 'tired']);
    await db.run(
      "INSERT INTO entry_emotions (entry_id, emotion_id, created_at) VALUES (?, 99, '2026-12-09')",
      [id(3)],
    );
    await moveToTrash(db, id(3));

    expect(await moodCounts(db)).toEqual({ 1: 0, 2: 0, 3: 0, 4: 0, 5: 2 });
    expect(await emotionCounts(db)).toEqual([
      { key: 'calm', count: 2 },
      { key: 'happy', count: 1 },
    ]);
    expect(await moodCounts(db, { fromDate: '2026-12-10' })).toEqual({
      1: 0,
      2: 0,
      3: 0,
      4: 0,
      5: 0,
    });
  });
});

describe('deletePermanently with links', () => {
  it('cancels the queued link inserts of an entry that never synced', async () => {
    await createTag(db, { id: id(100), name: 'work' });
    await synced();
    await entry(1);
    await setEntryTags(db, id(1), [id(100)]);
    await setEntryEmotions(db, id(1), ['calm']);

    await deletePermanently(db, id(1));
    expect(await queued()).toEqual([]);
  });

  it('deletes the links before the entry once they are on the server', async () => {
    await createTag(db, { id: id(100), name: 'work' });
    await entry(1);
    await setEntryTags(db, id(1), [id(100)]);
    await synced();

    await deletePermanently(db, id(1));
    expect(await queued()).toEqual([
      ['entry_tags', 'delete'],
      ['journal_entries', 'delete'],
    ]);
  });
});
