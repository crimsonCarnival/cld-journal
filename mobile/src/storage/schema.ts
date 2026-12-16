import { ATTACHMENTS_MIGRATION, SEARCH_MIGRATION } from './search-schema';
import type { SqlDb } from './sql';

// Local cache of ONE account (one database file per user, see expo-db.ts), so
// there is no user_id column. Synced tables mirror the server columns.
//
// No foreign keys on purpose: a pull can deliver a child row (entry_tags)
// before its parent (an entry updated after the sync horizon arrives on the
// next sync). The server enforces integrity; the cache is eventually consistent.
//
// Booleans are 0/1 and JSON is TEXT. change_txid/change_seq are NULL until
// the row has come back from the server at least once.

const MIGRATIONS: string[] = [
  /* 1 */ `
  CREATE TABLE profiles (
    id TEXT PRIMARY KEY,
    display_name TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    change_txid TEXT,
    change_seq INTEGER
  );

  CREATE TABLE user_preferences (
    user_id TEXT PRIMARY KEY,
    theme TEXT NOT NULL DEFAULT 'system',
    language TEXT NOT NULL DEFAULT 'system',
    editor_font_size TEXT NOT NULL DEFAULT 'medium',
    app_lock_enabled INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    change_txid TEXT,
    change_seq INTEGER
  );

  CREATE TABLE journal_entries (
    id TEXT PRIMARY KEY,
    title TEXT,
    content_json TEXT NOT NULL,
    content_text TEXT NOT NULL DEFAULT '',
    content_schema_version INTEGER NOT NULL DEFAULT 1,
    journal_at TEXT NOT NULL,
    entry_timezone TEXT NOT NULL,
    entry_date TEXT NOT NULL,
    mood INTEGER,
    is_favorite INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    -- Last server revision this row is based on. New local rows start at 1,
    -- the revision the server assigns on insert.
    revision INTEGER NOT NULL DEFAULT 1,
    change_txid TEXT,
    change_seq INTEGER
  );
  CREATE INDEX journal_entries_timeline_idx ON journal_entries (journal_at DESC)
    WHERE deleted_at IS NULL;
  CREATE INDEX journal_entries_date_idx ON journal_entries (entry_date)
    WHERE deleted_at IS NULL;

  CREATE TABLE tags (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    normalized_name TEXT NOT NULL,
    color TEXT,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    change_txid TEXT,
    change_seq INTEGER
  );

  CREATE TABLE entry_tags (
    entry_id TEXT NOT NULL,
    tag_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    change_txid TEXT,
    change_seq INTEGER,
    PRIMARY KEY (entry_id, tag_id)
  );

  CREATE TABLE entry_emotions (
    entry_id TEXT NOT NULL,
    emotion_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    change_txid TEXT,
    change_seq INTEGER,
    PRIMARY KEY (entry_id, emotion_id)
  );

  CREATE TABLE attachments (
    id TEXT PRIMARY KEY,
    entry_id TEXT NOT NULL,
    storage_path TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    width INTEGER,
    height INTEGER,
    deleted_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    change_txid TEXT,
    change_seq INTEGER
  );

  -- Pending local mutations, pushed in seq order. At most one PENDING op per
  -- row (later edits are coalesced into it); an op already sent (in_flight)
  -- is never modified, so a second pending op may exist beside it.
  CREATE TABLE outbox (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    table_name TEXT NOT NULL,
    row_key TEXT NOT NULL,
    op TEXT NOT NULL,
    in_flight INTEGER NOT NULL DEFAULT 0,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at INTEGER NOT NULL DEFAULT 0,
    -- A classification ('retry', 'rejected'), never server text: error
    -- messages can echo journal content.
    last_error TEXT,
    created_at TEXT NOT NULL
  );
  CREATE UNIQUE INDEX outbox_pending_row_idx ON outbox (table_name, row_key)
    WHERE in_flight = 0;

  CREATE TABLE sync_cursors (
    table_name TEXT PRIMARY KEY,
    txid TEXT NOT NULL,
    seq INTEGER NOT NULL
  );

  -- Both versions of a row whose push lost a revision race. Nothing is
  -- discarded until the user resolves it (milestone 6 UI).
  CREATE TABLE conflicts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    table_name TEXT NOT NULL,
    row_key TEXT NOT NULL,
    local_json TEXT NOT NULL,
    server_json TEXT,
    created_at TEXT NOT NULL
  );
  `,
  // 2: offline full-text search (M4).
  SEARCH_MIGRATION,
  // 3: attachment upload state and searchable file names (M5).
  ATTACHMENTS_MIGRATION,
];

/** Applies pending migrations, each in its own transaction. Tracked with PRAGMA user_version. */
export async function migrate(db: SqlDb): Promise<void> {
  const row = await db.first<{ user_version: number }>('PRAGMA user_version');
  const current = row?.user_version ?? 0;
  for (let version = current + 1; version <= MIGRATIONS.length; version++) {
    await db.transaction(async (tx) => {
      await tx.exec(MIGRATIONS[version - 1]!);
      // PRAGMA takes no bound parameters; version is our own integer.
      await tx.exec(`PRAGMA user_version = ${version}`);
    });
  }
}

/** Primary-key columns of each synced table, used to build outbox and tombstone keys. */
export const PRIMARY_KEYS = {
  profiles: ['id'],
  user_preferences: ['user_id'],
  journal_entries: ['id'],
  tags: ['id'],
  entry_tags: ['entry_id', 'tag_id'],
  entry_emotions: ['entry_id', 'emotion_id'],
  attachments: ['id'],
} as const;
export type LocalTable = keyof typeof PRIMARY_KEYS;

/** Stable JSON key of a row (columns in PRIMARY_KEYS order). */
export function rowKey(table: LocalTable, row: Record<string, unknown>): string {
  return JSON.stringify(PRIMARY_KEYS[table].map((column) => row[column]));
}
