import type { RichTextDoc } from '@journal/core';
import { beforeEach, describe, expect, it } from 'vitest';

import { setEntryEmotions } from './emotions';
import { createEntry, moveToTrash, restoreFromTrash, updateEntry } from './entries';
import { upsertRows } from './remote';
import { migrate } from './schema';
import { searchEntries, syncEmotionTerms, toMatchQuery } from './search';
import type { SqlDb } from './sql';
import { createTag, deleteTag, renameTag, setEntryTags } from './tags';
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
  await syncEmotionTerms(db);
});

const write = (n: number, title: string | null, body: string, day = '2026-12-09') =>
  createEntry(db, {
    id: id(n),
    journalAt: `${day}T10:00:00Z`,
    entryTimezone: 'UTC',
    title,
    contentJson: doc(body),
  });

const found = async (text: string, filter = {}) =>
  (await searchEntries(db, text, filter)).map((e) => e.id);

describe('toMatchQuery', () => {
  it('quotes every word as a prefix so user input is never FTS syntax', () => {
    expect(toMatchQuery('viaje León')).toBe('"viaje"* "León"*');
    expect(toMatchQuery('say "hi" OR NEAR(x)')).toBe('"say"* """hi"""* "OR"* "NEAR(x)"*');
  });

  it('returns null when nothing is searchable', () => {
    expect(toMatchQuery('   ')).toBeNull();
    expect(toMatchQuery('- * ""')).toBeNull();
  });
});

describe('searchEntries', () => {
  it('matches words by prefix, ignoring case and accents', async () => {
    await write(1, 'Día de campo', 'Fuimos a León con mi familia');
    await write(2, null, 'Nothing relevant here');

    expect(await found('leon')).toEqual([id(1)]);
    expect(await found('DIA camp')).toEqual([id(1)]);
    expect(await found('leon unrelated')).toEqual([]);
  });

  it('ranks a title hit above a body hit', async () => {
    await write(1, null, 'Some notes about the garden');
    await write(2, 'Garden', 'Planted tomatoes');
    expect(await found('garden')).toEqual([id(2), id(1)]);
  });

  it('follows edits, trash and restore', async () => {
    await write(1, null, 'first draft');
    await updateEntry(db, id(1), { contentJson: doc('final version') });
    expect(await found('draft')).toEqual([]);
    expect(await found('final')).toEqual([id(1)]);

    await moveToTrash(db, id(1));
    expect(await found('final')).toEqual([]);
    await restoreFromTrash(db, id(1));
    expect(await found('final')).toEqual([id(1)]);
  });

  it('finds tags, and follows renames and deletes', async () => {
    await write(1, null, 'text');
    await createTag(db, { id: id(100), name: 'Vacaciones' });
    await setEntryTags(db, id(1), [id(100)]);
    expect(await found('vacaciones')).toEqual([id(1)]);

    await renameTag(db, id(100), 'Holidays');
    expect(await found('vacaciones')).toEqual([]);
    expect(await found('holiday')).toEqual([id(1)]);

    await deleteTag(db, id(100));
    expect(await found('holiday')).toEqual([]);
  });

  it('finds emotions by their label in either language', async () => {
    await write(1, null, 'text');
    await setEntryEmotions(db, id(1), ['happy']);
    expect(await found('happy')).toEqual([id(1)]);
    expect(await found('feliz')).toEqual([id(1)]);
  });

  it('indexes entries that arrive from sync', async () => {
    await upsertRows(db, 'journal_entries', [
      {
        id: id(1),
        user_id: 'u',
        title: 'From another phone',
        content_json: doc('x'),
        content_text: 'synced words',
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
        change_seq: 1,
      },
    ]);
    expect(await found('synced')).toEqual([id(1)]);
  });

  it('applies the shared filters', async () => {
    await write(1, null, 'walk', '2026-12-01');
    await write(2, null, 'walk', '2026-12-09');
    expect(await found('walk', { fromDate: '2026-12-05' })).toEqual([id(2)]);
  });
});

describe('syncEmotionTerms', () => {
  it('is a no-op when the labels did not change', async () => {
    await write(1, null, 'text');
    await setEntryEmotions(db, id(1), ['calm']);
    await syncEmotionTerms(db);
    expect(await found('tranquil')).toEqual([id(1)]);
  });
});
