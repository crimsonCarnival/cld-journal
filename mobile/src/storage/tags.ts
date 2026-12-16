import { normalizeTagName, tagColorSchema, tagNameSchema } from '@journal/core';

import { enqueue } from './outbox';
import { rowKey } from './schema';
import type { SqlDb } from './sql';

export type Tag = {
  id: string;
  name: string;
  normalizedName: string;
  color: string | null;
};

export type TagWithCount = Tag & { entryCount: number };

type Row = { id: string; name: string; normalized_name: string; color: string | null };

const toTag = (row: Row): Tag => ({
  id: row.id,
  name: row.name,
  normalizedName: row.normalized_name,
  color: row.color,
});

/** Another live tag already uses this name (case-insensitively). */
export class TagNameTakenError extends Error {
  constructor(readonly existing: Tag) {
    super('Tag name already in use');
  }
}

async function findLiveByName(db: SqlDb, normalizedName: string): Promise<Tag | null> {
  const row = await db.first<Row>(
    `SELECT id, name, normalized_name, color FROM tags
      WHERE normalized_name = ? AND deleted_at IS NULL`,
    [normalizedName],
  );
  return row ? toTag(row) : null;
}

/** Live tags, alphabetical, with how many live entries use each. */
export async function listTags(db: SqlDb): Promise<TagWithCount[]> {
  const rows = await db.all<Row & { entry_count: number }>(
    `SELECT t.id, t.name, t.normalized_name, t.color,
            (SELECT count(*) FROM entry_tags et
               JOIN journal_entries e ON e.id = et.entry_id AND e.deleted_at IS NULL
              WHERE et.tag_id = t.id) AS entry_count
       FROM tags t
      WHERE t.deleted_at IS NULL
      ORDER BY t.normalized_name`,
  );
  return rows.map((row) => ({ ...toTag(row), entryCount: row.entry_count }));
}

/**
 * Creates a tag, or returns the live tag that already has this name: typing
 * "Viaje" when "viaje" exists picks the existing one instead of failing.
 */
export async function createTag(
  db: SqlDb,
  input: { id: string; name: string; color?: string | null },
): Promise<Tag> {
  const name = tagNameSchema.parse(input.name);
  const color = tagColorSchema.parse(input.color ?? null);
  const normalizedName = normalizeTagName(name);

  return db.transaction(async (tx) => {
    const existing = await findLiveByName(tx, normalizedName);
    if (existing) return existing;

    const now = new Date().toISOString();
    await tx.run(
      `INSERT INTO tags (id, name, normalized_name, color, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [input.id, name, normalizedName, color, now, now],
    );
    // normalized_name is computed by the server trigger; never sent.
    await enqueue(tx, 'tags', rowKey('tags', { id: input.id }), {
      kind: 'insert',
      payload: { id: input.id, name, color },
    });
    return { id: input.id, name, normalizedName, color };
  });
}

/** Renames a tag. Throws TagNameTakenError if another live tag has that name. */
export async function renameTag(db: SqlDb, id: string, newName: string): Promise<void> {
  const name = tagNameSchema.parse(newName);
  const normalizedName = normalizeTagName(name);
  await db.transaction(async (tx) => {
    const existing = await findLiveByName(tx, normalizedName);
    if (existing && existing.id !== id) throw new TagNameTakenError(existing);
    await tx.run('UPDATE tags SET name = ?, normalized_name = ?, updated_at = ? WHERE id = ?', [
      name,
      normalizedName,
      new Date().toISOString(),
      id,
    ]);
    await enqueue(tx, 'tags', rowKey('tags', { id }), {
      kind: 'update',
      baseRevision: null,
      patch: { name },
    });
  });
}

export async function setTagColor(db: SqlDb, id: string, color: string | null): Promise<void> {
  const value = tagColorSchema.parse(color);
  await db.transaction(async (tx) => {
    await tx.run('UPDATE tags SET color = ?, updated_at = ? WHERE id = ?', [
      value,
      new Date().toISOString(),
      id,
    ]);
    await enqueue(tx, 'tags', rowKey('tags', { id }), {
      kind: 'update',
      baseRevision: null,
      patch: { color: value },
    });
  });
}

/**
 * Deletes a tag (soft delete, which frees its name) and removes it from every
 * entry. The entries themselves are untouched.
 */
export async function deleteTag(db: SqlDb, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const links = await tx.all<{ entry_id: string }>(
      'SELECT entry_id FROM entry_tags WHERE tag_id = ?',
      [id],
    );
    for (const { entry_id } of links) {
      await removeLink(tx, entry_id, id);
    }
    const now = new Date().toISOString();
    await tx.run('UPDATE tags SET deleted_at = ?, updated_at = ? WHERE id = ?', [now, now, id]);
    await enqueue(tx, 'tags', rowKey('tags', { id }), {
      kind: 'update',
      baseRevision: null,
      patch: { deleted_at: now },
    });
  });
}

/** Live tags of an entry, alphabetical. */
export async function getEntryTags(db: SqlDb, entryId: string): Promise<Tag[]> {
  const rows = await db.all<Row>(
    `SELECT t.id, t.name, t.normalized_name, t.color
       FROM entry_tags et JOIN tags t ON t.id = et.tag_id
      WHERE et.entry_id = ? AND t.deleted_at IS NULL
      ORDER BY t.normalized_name`,
    [entryId],
  );
  return rows.map(toTag);
}

/** Live tags of several entries at once (for lists), keyed by entry id. */
export async function tagsForEntries(db: SqlDb, entryIds: string[]): Promise<Map<string, Tag[]>> {
  const byEntry = new Map<string, Tag[]>();
  if (entryIds.length === 0) return byEntry;
  const rows = await db.all<Row & { entry_id: string }>(
    `SELECT et.entry_id, t.id, t.name, t.normalized_name, t.color
       FROM entry_tags et JOIN tags t ON t.id = et.tag_id
      WHERE et.entry_id IN (${entryIds.map(() => '?').join(', ')}) AND t.deleted_at IS NULL
      ORDER BY t.normalized_name`,
    entryIds,
  );
  for (const row of rows) {
    const list = byEntry.get(row.entry_id) ?? [];
    list.push(toTag(row));
    byEntry.set(row.entry_id, list);
  }
  return byEntry;
}

async function removeLink(tx: SqlDb, entryId: string, tagId: string): Promise<void> {
  await tx.run('DELETE FROM entry_tags WHERE entry_id = ? AND tag_id = ?', [entryId, tagId]);
  await enqueue(tx, 'entry_tags', rowKey('entry_tags', { entry_id: entryId, tag_id: tagId }), {
    kind: 'delete',
    baseRevision: null,
  });
}

/** Makes the entry's tags exactly `tagIds`: adds the missing, removes the rest. */
export async function setEntryTags(db: SqlDb, entryId: string, tagIds: string[]): Promise<void> {
  const wanted = new Set(tagIds);
  await db.transaction(async (tx) => {
    const current = new Set(
      (
        await tx.all<{ tag_id: string }>('SELECT tag_id FROM entry_tags WHERE entry_id = ?', [
          entryId,
        ])
      ).map((r) => r.tag_id),
    );
    for (const tagId of current) {
      if (!wanted.has(tagId)) await removeLink(tx, entryId, tagId);
    }
    const now = new Date().toISOString();
    for (const tagId of wanted) {
      if (current.has(tagId)) continue;
      await tx.run('INSERT INTO entry_tags (entry_id, tag_id, created_at) VALUES (?, ?, ?)', [
        entryId,
        tagId,
        now,
      ]);
      await enqueue(tx, 'entry_tags', rowKey('entry_tags', { entry_id: entryId, tag_id: tagId }), {
        kind: 'insert',
        payload: { entry_id: entryId, tag_id: tagId },
      });
    }
  });
}
