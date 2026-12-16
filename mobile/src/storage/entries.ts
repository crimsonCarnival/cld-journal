import {
  CONTENT_SCHEMA_VERSION,
  contentSchemaVersionOf,
  EMPTY_DOC,
  localDateOf,
  plainTextOf,
  previewBlocksOf,
  sanitizeDoc,
  type PreviewBlock,
  type MoodLevel,
  type RichTextDoc,
} from '@journal/core';

import { removeAttachmentsInTransaction } from './attachments';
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
  /** Written by a newer app version (ADR 0002): shown, never saved by this one. */
  readOnly: boolean;
};

/** Summary for lists: no document, just a styled preview of its start. */
export type EntrySummary = Omit<Entry, 'contentJson' | 'droppedContent' | 'readOnly'> & {
  preview: PreviewBlock[];
};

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

/** A row selected with SUMMARY_COLUMNS. */
export type SummaryRow = Row;

const SUMMARY_COLUMNS = `id, title, content_text, content_json, journal_at, entry_timezone, entry_date, mood,
  is_favorite, deleted_at, created_at, updated_at, revision`;

/** The same columns qualified with alias `e`, for queries that join. */
export const SUMMARY_COLUMNS_E = SUMMARY_COLUMNS.split(',')
  .map((column) => `e.${column.trim()}`)
  .join(', ');

/** The start of the stored document, sanitized; unreadable JSON gives no preview. */
function previewOf(json: string): PreviewBlock[] {
  try {
    return previewBlocksOf(sanitizeDoc(JSON.parse(json)).doc);
  } catch {
    return [];
  }
}

export function toSummary(row: SummaryRow): EntrySummary {
  return {
    preview: previewOf(row.content_json),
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
  const row = await db.first<Row & { content_schema_version: number }>(
    `SELECT ${SUMMARY_COLUMNS}, content_schema_version FROM journal_entries WHERE id = ?`,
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
  const { preview: _preview, ...summary } = toSummary(row);
  return {
    ...summary,
    contentJson: doc,
    droppedContent: dropped,
    readOnly: row.content_schema_version > CONTENT_SCHEMA_VERSION,
  };
}

/** Filters shared by the timeline, calendar and search. All of them must match. */
export type EntryFilter = {
  favoritesOnly?: boolean;
  /** Any of these moods. Empty or absent: no mood filter. */
  moods?: MoodLevel[];
  /** Entries that have every one of these tags (each filter narrows). */
  tagIds?: string[];
  /** Only entries with at least one attachment. */
  withAttachments?: boolean;
  /** Inclusive local journal dates, YYYY-MM-DD (entry_date). */
  fromDate?: string;
  toDate?: string;
};

/** WHERE clauses for a filter, on table alias `e`. */
export function filterSql(filter: EntryFilter): { where: string[]; params: SqlValue[] } {
  const where: string[] = [];
  const params: SqlValue[] = [];
  if (filter.favoritesOnly) where.push('e.is_favorite = 1');
  if (filter.moods && filter.moods.length > 0) {
    where.push(`e.mood IN (${filter.moods.map(() => '?').join(', ')})`);
    params.push(...filter.moods);
  }
  for (const tagId of filter.tagIds ?? []) {
    where.push('EXISTS (SELECT 1 FROM entry_tags et WHERE et.entry_id = e.id AND et.tag_id = ?)');
    params.push(tagId);
  }
  if (filter.withAttachments) {
    where.push(
      'EXISTS (SELECT 1 FROM attachments a WHERE a.entry_id = e.id AND a.deleted_at IS NULL)',
    );
  }
  if (filter.fromDate) {
    where.push('e.entry_date >= ?');
    params.push(filter.fromDate);
  }
  if (filter.toDate) {
    where.push('e.entry_date <= ?');
    params.push(filter.toDate);
  }
  return { where, params };
}

export type ListOptions = EntryFilter & {
  /** Trash shows soft-deleted entries; everything else hides them. */
  trashed?: boolean;
  /** Newest first by default. */
  order?: 'desc' | 'asc';
  /** Keyset cursor: the last entry of the previous page. */
  after?: Pick<EntrySummary, 'journalAt' | 'id'> | null;
  limit?: number;
};

/** Paged by (journal_at, id), so new entries never shift a page. */
export async function listEntries(db: SqlDb, options: ListOptions = {}): Promise<EntrySummary[]> {
  const filter = filterSql(options);
  const where = [options.trashed ? 'e.deleted_at IS NOT NULL' : 'e.deleted_at IS NULL'];
  where.push(...filter.where);
  const params = [...filter.params];
  const asc = options.order === 'asc';
  if (options.after) {
    const cmp = asc ? '>' : '<';
    where.push(`(e.journal_at ${cmp} ? OR (e.journal_at = ? AND e.id ${cmp} ?))`);
    params.push(options.after.journalAt, options.after.journalAt, options.after.id);
  }
  params.push(options.limit ?? 30);
  const dir = asc ? 'ASC' : 'DESC';
  const rows = await db.all<SummaryRow>(
    `SELECT ${SUMMARY_COLUMNS_E} FROM journal_entries e
      WHERE ${where.join(' AND ')}
      ORDER BY e.journal_at ${dir}, e.id ${dir}
      LIMIT ?`,
    params,
  );
  return rows.map(toSummary);
}

/** Live entries per mood level within the filter. Entries without a mood are not counted. */
export async function moodCounts(
  db: SqlDb,
  filter: EntryFilter = {},
): Promise<Record<MoodLevel, number>> {
  const { where, params } = filterSql(filter);
  const rows = await db.all<{ mood: MoodLevel; count: number }>(
    `SELECT e.mood, count(*) AS count FROM journal_entries e
      WHERE e.deleted_at IS NULL AND e.mood IS NOT NULL ${where.map((w) => `AND ${w}`).join(' ')}
      GROUP BY e.mood`,
    params,
  );
  const counts: Record<MoodLevel, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of rows) counts[row.mood] = row.count;
  return counts;
}

export type DaySummary = {
  date: string;
  count: number;
  /**
   * Mood of the day's latest entry that has one. Deliberately not an
   * average: "very negative" and "very positive" on one day would average
   * to "neutral", which describes neither entry.
   */
  latestMood: MoodLevel | null;
};

/** Per-day entry counts and moods for the calendar, dates inclusive. */
export async function daySummaries(
  db: SqlDb,
  fromDate: string,
  toDate: string,
): Promise<Map<string, DaySummary>> {
  const rows = await db.all<{ entry_date: string; count: number; latest_mood: number | null }>(
    `SELECT e.entry_date, count(*) AS count,
            (SELECT m.mood FROM journal_entries m
              WHERE m.entry_date = e.entry_date AND m.deleted_at IS NULL AND m.mood IS NOT NULL
              ORDER BY m.journal_at DESC, m.id DESC LIMIT 1) AS latest_mood
       FROM journal_entries e
      WHERE e.deleted_at IS NULL AND e.entry_date BETWEEN ? AND ?
      GROUP BY e.entry_date`,
    [fromDate, toDate],
  );
  return new Map(
    rows.map((row) => [
      row.entry_date,
      {
        date: row.entry_date,
        count: row.count,
        latestMood: row.latest_mood as MoodLevel | null,
      },
    ]),
  );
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
    content_schema_version: contentSchemaVersionOf(contentJson),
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
        server.content_schema_version,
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
  return db.transaction((tx) => updateInTransaction(tx, id, patch));
}

async function updateInTransaction(tx: SqlDb, id: string, patch: EntryPatch) {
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
    set('content_schema_version', contentSchemaVersionOf(patch.contentJson));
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
}

// Only discard plain blank paragraphs. Preserve unsupported documents, structured
// content (even textless checklists), linked data and unresolved conflicts.
async function isBlank(tx: SqlDb, id: string) {
  const entry = await getEntry(tx, id);
  if (
    !entry ||
    entry.droppedContent ||
    entry.title?.trim() ||
    entry.contentText.trim() ||
    plainTextOf(entry.contentJson).trim() ||
    entry.isFavorite ||
    entry.mood !== null
  )
    return false;
  const blocks = entry.contentJson.content as
    { type: string; content?: { type: string }[] }[] | undefined;
  if (
    blocks?.some(
      (block) =>
        block.type !== 'paragraph' ||
        block.content?.some((node) => node.type !== 'text' && node.type !== 'hardBreak'),
    )
  )
    return false;
  const protectedData = await tx.first(
    `SELECT 1 WHERE
 EXISTS (SELECT 1 FROM entry_tags WHERE entry_id = ?) OR
 EXISTS (SELECT 1 FROM entry_emotions WHERE entry_id = ?) OR
 EXISTS (SELECT 1 FROM attachments WHERE entry_id = ?) OR
 EXISTS (SELECT 1 FROM conflicts WHERE table_name = 'journal_entries' AND row_key = ?) OR
 EXISTS (SELECT 1 FROM journal_entries WHERE id = ? AND content_schema_version > ?)`,
    [id, id, id, rowKey('journal_entries', { id }), id, CONTENT_SCHEMA_VERSION],
  );
  return !protectedData;
}

export const moveToTrash = (db: SqlDb, id: string) =>
  db.transaction(async (tx) =>
    (await isBlank(tx, id))
      ? deleteInTransaction(tx, id)
      : updateInTransaction(tx, id, { deletedAt: new Date().toISOString() }),
  );

export const restoreFromTrash = (db: SqlDb, id: string) => updateEntry(db, id, { deletedAt: null });

/**
 * Permanent delete (empty trash). Links to tags and emotions are deleted
 * explicitly, before the entry: for an entry that never reached the server
 * this cancels their queued inserts (which would otherwise be pushed after
 * the entry's own insert was cancelled, and fail on the foreign key).
 */
export async function deletePermanently(db: SqlDb, id: string): Promise<void> {
  return db.transaction((tx) => deleteInTransaction(tx, id));
}

async function deleteInTransaction(tx: SqlDb, id: string) {
  const current = await tx.first<{ revision: number }>(
    'SELECT revision FROM journal_entries WHERE id = ?',
    [id],
  );
  if (!current) return;
  const tagLinks = await tx.all<{ tag_id: string }>(
    'SELECT tag_id FROM entry_tags WHERE entry_id = ?',
    [id],
  );
  for (const { tag_id } of tagLinks) {
    await enqueue(tx, 'entry_tags', rowKey('entry_tags', { entry_id: id, tag_id }), {
      kind: 'delete',
      baseRevision: null,
    });
  }
  const emotionLinks = await tx.all<{ emotion_id: number }>(
    'SELECT emotion_id FROM entry_emotions WHERE entry_id = ?',
    [id],
  );
  for (const { emotion_id } of emotionLinks) {
    await enqueue(tx, 'entry_emotions', rowKey('entry_emotions', { entry_id: id, emotion_id }), {
      kind: 'delete',
      baseRevision: null,
    });
  }
  // Stored files are not removed by the server's cascade, so they are
  // scheduled for deletion here; local copies go in the next folder sweep.
  await removeAttachmentsInTransaction(tx, { entryId: id });
  await tx.run('DELETE FROM entry_tags WHERE entry_id = ?', [id]);
  await tx.run('DELETE FROM entry_emotions WHERE entry_id = ?', [id]);
  await tx.run('DELETE FROM journal_entries WHERE id = ?', [id]);
  await enqueue(tx, 'journal_entries', rowKey('journal_entries', { id }), {
    kind: 'delete',
    baseRevision: current.revision,
  });
}
