import { tombstoneApplies, type ChangeStamp, type PullTable } from '@journal/core';

import { pendingKeys } from './outbox';
import { PRIMARY_KEYS, rowKey, type LocalTable } from './schema';
import type { SqlDb, SqlValue } from './sql';

// Server columns kept locally, per table (user_id is dropped: one DB per account).
const COLUMNS: Record<LocalTable, readonly string[]> = {
  profiles: ['id', 'display_name', 'created_at', 'updated_at'],
  user_preferences: [
    'user_id',
    'theme',
    'language',
    'editor_font_size',
    'app_lock_enabled',
    'created_at',
    'updated_at',
  ],
  journal_entries: [
    'id',
    'title',
    'content_json',
    'content_text',
    'content_schema_version',
    'journal_at',
    'entry_timezone',
    'entry_date',
    'mood',
    'is_favorite',
    'deleted_at',
    'created_at',
    'updated_at',
    'revision',
  ],
  tags: ['id', 'name', 'normalized_name', 'color', 'deleted_at', 'created_at', 'updated_at'],
  entry_tags: ['entry_id', 'tag_id', 'created_at'],
  entry_emotions: ['entry_id', 'emotion_id', 'created_at'],
  attachments: [
    'id',
    'entry_id',
    'storage_path',
    'mime_type',
    'original_filename',
    'size_bytes',
    'width',
    'height',
    'deleted_at',
    'created_at',
    'updated_at',
  ],
};

function toSql(value: unknown): SqlValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number' || typeof value === 'string') return value;
  return JSON.stringify(value); // content_json
}

/** Writes server rows into the local cache, except rows with a local change still queued. */
export async function upsertRows(tx: SqlDb, table: LocalTable, rows: Record<string, unknown>[]) {
  const columns = [...COLUMNS[table], 'change_txid', 'change_seq'];
  const keys = PRIMARY_KEYS[table] as readonly string[];
  const updates = columns.filter((c) => !keys.includes(c)).map((c) => `${c} = excluded.${c}`);
  const sql = `INSERT INTO ${table} (${columns.join(', ')})
    VALUES (${columns.map(() => '?').join(', ')})
    ON CONFLICT (${keys.join(', ')}) DO UPDATE SET ${updates.join(', ')}`;

  // A row with a local change still queued keeps its local version. The push
  // will hit a revision conflict and the engine fetches the server row then,
  // so the remote change is not lost.
  const pending = await pendingKeys(tx, table);
  for (const row of rows) {
    if (pending.has(rowKey(table, row))) continue;
    await tx.run(
      sql,
      columns.map((c) => toSql(row[c])),
    );
  }
}

type Tombstone = { table_name: LocalTable; row_key: Record<string, unknown> } & {
  change_txid: string;
  change_seq: number;
};

async function applyTombstones(tx: SqlDb, tombstones: Tombstone[]) {
  for (const t of tombstones) {
    const table = t.table_name;
    const keys = PRIMARY_KEYS[table] as readonly string[];
    const where = keys.map((k) => `${k} = ?`).join(' AND ');
    const params = keys.map((k) => toSql(t.row_key[k]));

    const pending = await pendingKeys(tx, table);
    if (pending.has(rowKey(table, t.row_key))) continue; // keep local edits; see upsertRows

    const local = await tx.first<{ change_txid: string | null; change_seq: number | null }>(
      `SELECT change_txid, change_seq FROM ${table} WHERE ${where}`,
      params,
    );
    if (!local) continue;
    // A row never seen from the server (NULL stamp) predates nothing; treat it as oldest.
    const stamp: ChangeStamp = { txid: local.change_txid ?? '0', seq: local.change_seq ?? 0 };
    if (tombstoneApplies(stamp, { txid: t.change_txid, seq: t.change_seq })) {
      await tx.run(`DELETE FROM ${table} WHERE ${where}`, params);
    }
  }
}

/**
 * Stores one pulled page and its cursor in a single transaction (see
 * pullTable in @journal/core for why they must commit together).
 */
export async function applyPulledPage(
  db: SqlDb,
  table: PullTable,
  rows: Record<string, unknown>[],
  next: ChangeStamp,
): Promise<void> {
  await db.transaction(async (tx) => {
    if (table === 'sync_tombstones') await applyTombstones(tx, rows as Tombstone[]);
    else await upsertRows(tx, table, rows);
    await tx.run(
      `INSERT INTO sync_cursors (table_name, txid, seq) VALUES (?, ?, ?)
         ON CONFLICT (table_name) DO UPDATE SET txid = excluded.txid, seq = excluded.seq`,
      [table, next.txid, next.seq],
    );
  });
}

export async function readCursor(db: SqlDb, table: PullTable): Promise<ChangeStamp | null> {
  return db.first<ChangeStamp>('SELECT txid, seq FROM sync_cursors WHERE table_name = ?', [table]);
}
