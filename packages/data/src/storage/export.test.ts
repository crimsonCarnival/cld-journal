import { describe, expect, it } from 'vitest';

import { setEntryEmotions } from './emotions';
import { createEntry, moveToTrash } from './entries';
import { collectExport } from './export';
import { migrate } from './schema';
import { openTestDb } from './test-db';
import { createTag, setEntryTags } from './tags';

const ENTRY = '00000000-0000-4000-8000-0000000000e1';
const OLD = '00000000-0000-4000-8000-0000000000e2';

describe('collectExport', () => {
  it('includes every entry with tags, emotions and the trash', async () => {
    const db = openTestDb();
    await migrate(db);
    await createEntry(db, {
      id: ENTRY,
      journalAt: '2026-12-16T10:00:00Z',
      entryTimezone: 'UTC',
      title: 'Today',
      mood: 4,
    });
    await createEntry(db, {
      id: OLD,
      journalAt: '2026-12-01T10:00:00Z',
      entryTimezone: 'UTC',
      title: 'Old',
    });
    await moveToTrash(db, OLD);
    const tag = await createTag(db, { id: '00000000-0000-4000-8000-0000000000t1', name: 'Viaje' });
    await setEntryTags(db, ENTRY, [tag.id]);
    await setEntryEmotions(db, ENTRY, ['happy']);

    const entries = await collectExport(db);
    expect(entries.map((e) => e.id)).toEqual([OLD, ENTRY]);
    expect(entries[0]!.deletedAt).not.toBeNull();
    expect(entries[1]).toMatchObject({
      title: 'Today',
      mood: 4,
      tags: ['Viaje'],
      emotions: ['happy'],
      attachments: [],
      contentJson: { type: 'doc' },
    });
  });
});
