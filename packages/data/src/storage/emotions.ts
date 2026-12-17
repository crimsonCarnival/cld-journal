import { emotionIdOf, emotionKeyOf, type EmotionKey } from '@journal/core';

import { filterSql, type EntryFilter } from './entries';
import { enqueue } from './outbox';
import { rowKey } from './schema';
import type { SqlDb } from './sql';

/** Emotions of an entry in EMOTION_KEYS order. Ids unknown to this app version are skipped. */
export async function getEntryEmotions(db: SqlDb, entryId: string): Promise<EmotionKey[]> {
  const rows = await db.all<{ emotion_id: number }>(
    'SELECT emotion_id FROM entry_emotions WHERE entry_id = ? ORDER BY emotion_id',
    [entryId],
  );
  return rows.map((r) => emotionKeyOf(r.emotion_id)).filter((k): k is EmotionKey => k !== null);
}

const key = (entryId: string, emotionId: number) =>
  rowKey('entry_emotions', { entry_id: entryId, emotion_id: emotionId });

/**
 * Makes the entry's emotions exactly `keys`. Rows with ids this app does not
 * know (added by a newer version) are left alone rather than deleted.
 */
export async function setEntryEmotions(
  db: SqlDb,
  entryId: string,
  keys: EmotionKey[],
): Promise<void> {
  const wanted = new Set(keys.map(emotionIdOf));
  await db.transaction(async (tx) => {
    const current = new Set(
      (
        await tx.all<{ emotion_id: number }>(
          'SELECT emotion_id FROM entry_emotions WHERE entry_id = ?',
          [entryId],
        )
      ).map((r) => r.emotion_id),
    );
    for (const id of current) {
      if (wanted.has(id) || emotionKeyOf(id) === null) continue;
      await tx.run('DELETE FROM entry_emotions WHERE entry_id = ? AND emotion_id = ?', [
        entryId,
        id,
      ]);
      await enqueue(tx, 'entry_emotions', key(entryId, id), { kind: 'delete', baseRevision: null });
    }
    const now = new Date().toISOString();
    for (const id of wanted) {
      if (current.has(id)) continue;
      await tx.run(
        'INSERT INTO entry_emotions (entry_id, emotion_id, created_at) VALUES (?, ?, ?)',
        [entryId, id, now],
      );
      await enqueue(tx, 'entry_emotions', key(entryId, id), {
        kind: 'insert',
        payload: { entry_id: entryId, emotion_id: id },
      });
    }
  });
}

/** How many live entries within the filter carry each emotion, most used first. */
export async function emotionCounts(
  db: SqlDb,
  filter: EntryFilter = {},
): Promise<{ key: EmotionKey; count: number }[]> {
  const { where, params } = filterSql(filter);
  const rows = await db.all<{ emotion_id: number; count: number }>(
    `SELECT ee.emotion_id, count(*) AS count
       FROM entry_emotions ee JOIN journal_entries e ON e.id = ee.entry_id
      WHERE e.deleted_at IS NULL ${where.map((w) => `AND ${w}`).join(' ')}
      GROUP BY ee.emotion_id
      ORDER BY count DESC, ee.emotion_id`,
    params,
  );
  return rows.flatMap((row) => {
    const key = emotionKeyOf(row.emotion_id);
    return key ? [{ key, count: row.count }] : [];
  });
}
