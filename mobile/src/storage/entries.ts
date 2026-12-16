import {
  CONTENT_SCHEMA_VERSION,
  EMPTY_DOC,
  localDateOf,
  plainTextOf,
  sanitizeDoc,
  type MoodLevel,
  type RichTextDoc,
} from '@journal/core';

import { enqueue } from './outbox';
import { rowKey } from './schema';
import type { SqlDb, SqlValue } from './sql';

export type Entry = {
  id: string;
  title: string | null;
  contentJson: RichTextDoc;
  contentText: string;
  journalAt: string;
  entryTimezone: string;
  entryDate: string;
  mood: MoodLevel | null;
  isFavorite: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
  revision: number;
  /** Content dropped on load because this app version does not support it. */
  droppedContent: number;
};

/** Summary for lists: no document, just a preview. */
export type EntrySummary = Omit<Entry, 'contentJson' | 'droppedContent'>;

type Row = {
  id: string;
  title: string | null;
  content_json: string;
  content_text: string;
  journal_at: string;
  entry_timezone: string;
  entry_date: string;
  mood: number | null;
  is_favorite: number;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
  revision: number;
};

const SUMMARY_COLUMNS = `id, title, content_text, journal_at, entry_timezone, entry_date, mood,
  is_favorite, deleted_at, created_at, updated_at, revision`;

function toSummary(row: Omit<Row, 'content_json'>): EntrySummary {
  return {
    id: row.id,
    title: row.title,
    contentText: row.content_text,
    journalAt: row.journal_at,
    entryTimezone: row.entry_timezone,
    entryDate: row.entry_date,
    mood: row.mood as MoodLevel | null,
    isFavorite: row.is_favorite === 1,
    deletedAt: row.deleted_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    revision: row.revision,
  };
}

export async function getEntry(db: SqlDb, id: string): Promise<Entry | null> {
  const row = await db.first<Row>(
    `SELECT ${SUMMARY_COLUMNS}, content_json FROM journal_entries WHERE id = ?`,
    [id],
  );
  if (!row) return null;
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(row.content_json);
  } catch {
    // Corrupt local JSON: sanitizeDoc turns it into an empty doc and counts it.
  }
  const { doc, dropped } = sanitizeDoc(parsed);
  return { ...toSummary(row), contentJson: doc, droppedContent: dropped };
}

export type ListOptions = {
  /** Trash shows soft-deleted entries; everything else hides them. */
  trashed?: boolean;
  favoritesOnly?: boolean;
  /** Keyset cursor: the last entry of the previous page. */
  after?: Pick<EntrySummary, 'journalAt' | 'id'> | null;
  limit?: number;
};

/** Newest first, paged by (journal_at, id) so new entries never shift a page. */
export async function listEntries(db: SqlDb, options: ListOptions = {}): Promise<EntrySummary[]> {
  const where = [options.trashed ? 'deleted_at IS NOT NULL' : 'deleted_at IS NULL'];
  const params: SqlValue[] = [];
  if (options.favoritesOnly) where.push('is_favorite = 1');
  if (options.after) {
    where.push('(journal_at < ? OR (journal_at = ? AND id < ?))');
    params.push(options.after.journalAt, options.after.journalAt, options.after.id);
  }
  params.push(options.limit ?? 30);
  const rows = await db.all<Omit<Row, 'content_json'>>(
    `SELECT ${SUMMARY_COLUMNS} FROM journal_entries
      WHERE ${where.join(' AND ')}
      ORDER BY journal_at DESC, id DESC
      LIMIT ?`,
    params,
  );
  return rows.map(toSummary);
}

export type NewEntry = {
  id: string;
  /** ISO instant with offset; the moment the entry is about. */
  journalAt: string;
  entryTimezone: string;
  title?: string | null;
  contentJson?: RichTextDoc;
  mood?: MoodLevel | null;
  isFavorite?: boolean;
};

/** Normalises to UTC so local ordering by text matches ordering by time. */
const utc = (iso: string) => new Date(iso).toISOString();

export async function createEntry(db: SqlDb, input: NewEntry): Promise<void> {
  const contentJson = input.contentJson ?? EMPTY_DOC;
  const journalAt = utc(input.journalAt);
  const server = {
    id: input.id,
    title: input.title ?? null,
    content_json: contentJson,
    content_text: plainTextOf(contentJson),
    content_schema_version: CONTENT_SCHEMA_VERSION,
    journal_at: journalAt,
    entry_timezone: input.entryTimezone,
    mood: input.mood ?? null,
    is_favorite: input.isFavorite ?? false,
  };
  const now = new Date().toISOString();

  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO journal_entries (id, title, content_json, content_text, content_schema_version,
         journal_at, entry_timezone, entry_date, mood, is_favorite, created_at, updated_at, revision)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        server.id,
        server.title,
        JSON.stringify(contentJson),
        server.content_text,
        CONTENT_SCHEMA_VERSION,
        journalAt,
        server.entry_timezone,
        localDateOf(new Date(journalAt), server.entry_timezone),
        server.mood,
        server.is_favorite ? 1 : 0,
        now,
        now,
      ],
    );
    await enqueue(tx, 'journal_entries', rowKey('journal_entries', { id: input.id }), {
      kind: 'insert',
      payload: server,
    });
  });
}

export type EntryPatch = Partial<{
  title: string | null;
  contentJson: RichTextDoc;
  journalAt: string;
  entryTimezone: string;
  mood: MoodLevel | null;
  isFavorite: boolean;
  deletedAt: string | null;
}>;

/**
 * Saves changes locally and queues them, in one transaction. The queued op is
 * based on the revision the row has right now, so an edit made meanwhile on
 * another device is detected as a conflict when this is pushed.
 */
export async function updateEntry(db: SqlDb, id: string, patch: EntryPatch): Promise<void> {
  await db.transaction(async (tx) => {
    const current = await tx.first<{
      revision: number;
      journal_at: string;
      entry_timezone: string;
    }>('SELECT revision, journal_at, entry_timezone FROM journal_entries WHERE id = ?', [id]);
    if (!current) throw new Error('Entry not found');

    const local: Record<string, SqlValue> = {};
    const server: Record<string, unknown> = {};
    const set = (column: string, localValue: SqlValue, serverValue: unknown = localValue) => {
      local[column] = localValue;
      server[column] = serverValue;
    };

    if (patch.title !== undefined) set('title', patch.title);
    if (patch.contentJson !== undefined) {
      set('content_json', JSON.stringify(patch.contentJson), patch.contentJson);
      set('content_text', plainTextOf(patch.contentJson));
      set('content_schema_version', CONTENT_SCHEMA_VERSION);
    }
    if (patch.journalAt !== undefined) set('journal_at', utc(patch.journalAt));
    if (patch.entryTimezone !== undefined) set('entry_timezone', patch.entryTimezone);
    if (patch.mood !== undefined) set('mood', patch.mood);
    if (patch.isFavorite !== undefined)
      set('is_favorite', patch.isFavorite ? 1 : 0, patch.isFavorite);
    if (patch.deletedAt !== undefined) set('deleted_at', patch.deletedAt);
    if (Object.keys(local).length === 0) return;

    if (patch.journalAt !== undefined || patch.entryTimezone !== undefined) {
      // entry_date is server-computed (not sent); keep the local copy in step.
      local.entry_date = localDateOf(
        new Date((local.journal_at as string | undefined) ?? current.journal_at),
        (local.entry_timezone as string | undefined) ?? current.entry_timezone,
      );
    }
    local.updated_at = new Date().toISOString();

    const columns = Object.keys(local);
    await tx.run(
      `UPDATE journal_entries SET ${columns.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`,
      [...columns.map((c) => local[c] ?? null), id],
    );
    await enqueue(tx, 'journal_entries', rowKey('journal_entries', { id }), {
      kind: 'update',
      baseRevision: current.revision,
      patch: server,
    });
  });
}

export const moveToTrash = (db: SqlDb, id: string) =>
  updateEntry(db, id, { deletedAt: new Date().toISOString() });

export const restoreFromTrash = (db: SqlDb, id: string) => updateEntry(db, id, { deletedAt: null });

/**
 * Permanent delete (empty trash). The server cascades to tags, emotions and
 * attachments and leaves tombstones; locally the links go now.
 */
export async function deletePermanently(db: SqlDb, id: string): Promise<void> {
  await db.transaction(async (tx) => {
    const current = await tx.first<{ revision: number }>(
      'SELECT revision FROM journal_entries WHERE id = ?',
      [id],
    );
    if (!current) return;
    await tx.run('DELETE FROM journal_entries WHERE id = ?', [id]);
    await tx.run('DELETE FROM entry_tags WHERE entry_id = ?', [id]);
    await tx.run('DELETE FROM entry_emotions WHERE entry_id = ?', [id]);
    await enqueue(tx, 'journal_entries', rowKey('journal_entries', { id }), {
      kind: 'delete',
      baseRevision: current.revision,
    });
  });
}
