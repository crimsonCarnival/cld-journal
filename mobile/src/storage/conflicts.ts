import { sanitizeDoc, type MoodLevel, type RichTextDoc } from '@journal/core';

import { createEntry, deletePermanently, updateEntry } from './entries';
import type { SqlDb, SqlValue } from './sql';

// Resolving the copies the sync engine saves when a push loses a revision
// race (see recordConflict in services/sync-engine.ts). When a conflict is
// recorded the server version has already become the live row, so "keep the
// server version" only has to drop the saved copy. Nothing here deletes
// writing without the user choosing it.

export type EntryVersion = {
  title: string | null;
  contentJson: RichTextDoc;
  contentText: string;
  mood: MoodLevel | null;
  isFavorite: boolean;
  journalAt: string;
  entryTimezone: string;
  /** Set when that version is in the trash. */
  deletedAt: string | null;
};

export type Conflict =
  | {
      id: number;
      kind: 'entry';
      entryId: string;
      createdAt: string;
      /** null: this device deleted the entry for good. */
      mine: EntryVersion | null;
      /** null: the entry no longer exists on the server. */
      server: EntryVersion | null;
    }
  /** Settings, tags and links have no writing to lose: they can only be dismissed. */
  | { id: number; kind: 'other'; table: string; createdAt: string };

type Row = Record<string, unknown>;

const isOp = (row: Row) => typeof row.kind === 'string' && !('id' in row);

function toVersion(row: Row | null): EntryVersion | null {
  if (!row || isOp(row)) return null;
  // Local rows store content as text; server rows carry the parsed JSON.
  const raw =
    typeof row.content_json === 'string' ? JSON.parse(row.content_json) : row.content_json;
  return {
    title: (row.title as string | null) ?? null,
    contentJson: sanitizeDoc(raw).doc,
    contentText: (row.content_text as string | null) ?? '',
    mood: (row.mood as MoodLevel | null) ?? null,
    isFavorite: row.is_favorite === true || row.is_favorite === 1,
    journalAt: row.journal_at as string,
    entryTimezone: row.entry_timezone as string,
    deletedAt: (row.deleted_at as string | null) ?? null,
  };
}

type ConflictRow = {
  id: number;
  table_name: string;
  row_key: string;
  local_json: string;
  server_json: string | null;
  created_at: string;
};

function toConflict(row: ConflictRow): Conflict {
  if (row.table_name !== 'journal_entries') {
    return { id: row.id, kind: 'other', table: row.table_name, createdAt: row.created_at };
  }
  const [entryId] = JSON.parse(row.row_key) as [string];
  return {
    id: row.id,
    kind: 'entry',
    entryId,
    createdAt: row.created_at,
    mine: toVersion(JSON.parse(row.local_json) as Row),
    server: row.server_json ? toVersion(JSON.parse(row.server_json) as Row) : null,
  };
}

export async function listConflicts(db: SqlDb): Promise<Conflict[]> {
  const rows = await db.all<ConflictRow>('SELECT * FROM conflicts ORDER BY created_at, id');
  return rows.map(toConflict);
}

export async function conflictCount(db: SqlDb): Promise<number> {
  const row = await db.first<{ n: number }>('SELECT count(*) AS n FROM conflicts');
  return row?.n ?? 0;
}

async function getConflict(db: SqlDb, id: number): Promise<Conflict | null> {
  const row = await db.first<ConflictRow>('SELECT * FROM conflicts WHERE id = ?', [id]);
  return row ? toConflict(row) : null;
}

/** Keeps the server version (already live) and drops this device's copy. */
export async function keepServerVersion(db: SqlDb, id: number): Promise<void> {
  await db.run('DELETE FROM conflicts WHERE id = ?', [id]);
}

/**
 * Makes this device's version the live one: written over the server version
 * as a normal edit, or re-created if the server no longer has the entry.
 * For a deletion made here, deletes the entry for good.
 */
export async function keepMyVersion(db: SqlDb, id: number, newId: () => string): Promise<void> {
  const conflict = await getConflict(db, id);
  if (!conflict || conflict.kind !== 'entry') return;
  const { mine, server, entryId } = conflict;
  if (!mine) {
    const live = await db.first<{ id: string }>('SELECT id FROM journal_entries WHERE id = ?', [
      entryId,
    ]);
    if (live) await deletePermanently(db, entryId);
  } else if (server) {
    await updateEntry(db, entryId, {
      title: mine.title,
      contentJson: mine.contentJson,
      mood: mine.mood,
      isFavorite: mine.isFavorite,
      journalAt: mine.journalAt,
      entryTimezone: mine.entryTimezone,
      deletedAt: mine.deletedAt,
    });
  } else {
    await createCopy(db, mine, newId());
  }
  await db.run('DELETE FROM conflicts WHERE id = ?', [id]);
}

/** Keeps both: this device's version becomes a separate entry. */
export async function keepBoth(db: SqlDb, id: number, newId: () => string): Promise<void> {
  const conflict = await getConflict(db, id);
  if (!conflict || conflict.kind !== 'entry' || !conflict.mine) return;
  await createCopy(db, conflict.mine, newId());
  await db.run('DELETE FROM conflicts WHERE id = ?', [id]);
}

async function createCopy(db: SqlDb, version: EntryVersion, id: string) {
  await createEntry(db, {
    id,
    journalAt: version.journalAt,
    entryTimezone: version.entryTimezone,
    title: version.title,
    contentJson: version.contentJson,
    mood: version.mood,
    isFavorite: version.isFavorite,
  });
}

// --- Refused changes ---------------------------------------------------------

export type RefusedChange = {
  seq: number;
  table: string;
  kind: 'insert' | 'update' | 'delete';
  /** The entry it belongs to, when there is one, to open it. */
  entryId: string | null;
};

/** Queued changes the server refused; they stay parked until retried or discarded. */
export async function listRefused(db: SqlDb): Promise<RefusedChange[]> {
  const rows = await db.all<{ seq: number; table_name: string; row_key: string; kind: string }>(
    `SELECT seq, table_name, row_key, json_extract(op, '$.kind') AS kind
       FROM outbox WHERE last_error = 'rejected' ORDER BY seq`,
  );
  return rows.map((r) => {
    const key = JSON.parse(r.row_key) as string[];
    const entryId =
      r.table_name === 'journal_entries' || r.table_name.startsWith('entry_')
        ? (key[0] ?? null)
        : null;
    return {
      seq: r.seq,
      table: r.table_name,
      kind: r.kind as RefusedChange['kind'],
      entryId,
    };
  });
}

export async function refusedCount(db: SqlDb): Promise<number> {
  const row = await db.first<{ n: number }>(
    "SELECT count(*) AS n FROM outbox WHERE last_error = 'rejected'",
  );
  return row?.n ?? 0;
}

/** Sends every refused change again on the next sync (after a fix on the server, say). */
export async function retryRefused(db: SqlDb): Promise<void> {
  await db.run(
    "UPDATE outbox SET attempts = 0, next_attempt_at = 0, last_error = NULL WHERE last_error = 'rejected'",
  );
}

/**
 * Drops a refused change and lets the next sync restore the server's version
 * of that table: a full re-pull overwrites local rows with server values. A
 * refused insert has no server version, so its local row is removed as well.
 */
export async function discardRefused(db: SqlDb, seq: number): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await tx.first<{ table_name: string; row_key: string; kind: string }>(
      `SELECT table_name, row_key, json_extract(op, '$.kind') AS kind
         FROM outbox WHERE seq = ? AND last_error = 'rejected'`,
      [seq],
    );
    if (!row) return;
    await tx.run('DELETE FROM outbox WHERE seq = ?', [seq]);
    if (row.kind === 'insert') await deleteLocalRow(tx, row.table_name, row.row_key);
    await tx.run('DELETE FROM sync_cursors WHERE table_name = ?', [row.table_name]);
  });
}

/** Removes a row the server never had, with the local rows that hang off it. */
async function deleteLocalRow(tx: SqlDb, table: string, rowKey: string) {
  const key = JSON.parse(rowKey) as SqlValue[];
  switch (table) {
    case 'journal_entries':
      for (const child of ['entry_tags', 'entry_emotions']) {
        await tx.run(`DELETE FROM ${child} WHERE entry_id = ?`, [key[0] ?? null]);
      }
      await tx.run(
        'DELETE FROM attachment_files WHERE attachment_id IN (SELECT id FROM attachments WHERE entry_id = ?)',
        [key[0] ?? null],
      );
      await tx.run('DELETE FROM attachments WHERE entry_id = ?', [key[0] ?? null]);
      await tx.run('DELETE FROM journal_entries WHERE id = ?', [key[0] ?? null]);
      return;
    case 'tags':
      await tx.run('DELETE FROM entry_tags WHERE tag_id = ?', [key[0] ?? null]);
      await tx.run('DELETE FROM tags WHERE id = ?', [key[0] ?? null]);
      return;
    case 'entry_tags':
      await tx.run('DELETE FROM entry_tags WHERE entry_id = ? AND tag_id = ?', [
        key[0] ?? null,
        key[1] ?? null,
      ]);
      return;
    case 'entry_emotions':
      await tx.run('DELETE FROM entry_emotions WHERE entry_id = ? AND emotion_id = ?', [
        key[0] ?? null,
        key[1] ?? null,
      ]);
      return;
    case 'attachments':
      await tx.run('DELETE FROM attachment_files WHERE attachment_id = ?', [key[0] ?? null]);
      await tx.run('DELETE FROM attachments WHERE id = ?', [key[0] ?? null]);
      return;
    default:
      // profiles, user_preferences: the re-pull restores them.
      return;
  }
}
