import {
  classifyPushError,
  INITIAL_CURSOR,
  PULL_TABLES,
  pullTable,
  type ChangeStamp,
  type OutboxOp,
  type PullTable,
  type PushError,
} from '@journal/core';

import { deleteRemoved, uploadPending, type FileApi } from './attachment-sync';
import { ack, fail, markInFlight, nextDue, type OutboxEntry } from '../storage/outbox';
import { applyPulledPage, readCursor, upsertRows } from '../storage/remote';
import { PRIMARY_KEYS, type LocalTable } from '../storage/schema';
import type { SqlDb, SqlValue } from '../storage/sql';

type Row = Record<string, unknown>;

/** Everything the engine needs from the server. supabase-sync-api.ts implements it. */
export type SyncApi = {
  horizon: () => Promise<string>;
  pullPage: (table: PullTable, after: ChangeStamp, horizon: string) => Promise<unknown>;
  insert: (table: LocalTable, payload: Row) => Promise<{ error: PushError | null }>;
  /** Applies `patch` only if the row's revision is still `baseRevision` (when not null). */
  update: (
    table: LocalTable,
    key: Row,
    baseRevision: number | null,
    patch: Row,
  ) => Promise<{ matched: boolean; revision: number | null; error: PushError | null }>;
  remove: (
    table: LocalTable,
    key: Row,
    baseRevision: number | null,
  ) => Promise<{ matched: boolean; error: PushError | null }>;
  fetchRow: (table: LocalTable, key: Row) => Promise<Row | null>;
};

export type SyncResult = { pushed: number; conflicts: number; pulled: boolean };

const keyObject = (table: LocalTable, rowKey: string): Row => {
  const values = JSON.parse(rowKey) as unknown[];
  return Object.fromEntries(PRIMARY_KEYS[table].map((column, i) => [column, values[i]]));
};

/** Deep equality for JSON values; jsonb does not preserve key order. */
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => sameJson((a as Row)[k], (b as Row)[k]));
}

/** True if the server row already holds every value in `patch` (our own retried write). */
const alreadyApplied = (patch: Row, server: Row) =>
  Object.entries(patch).every(([k, v]) => sameJson(v, server[k]));

/**
 * Lost a revision race. The local version (or, if it was deleted locally, the
 * op) is saved as a conflict copy, and the server version becomes the live row.
 * Resolution UI: milestone 6.
 */
async function recordConflict(db: SqlDb, entry: OutboxEntry, server: Row | null) {
  const key = keyObject(entry.table, entry.rowKey);
  const where = Object.keys(key)
    .map((k) => `${k} = ?`)
    .join(' AND ');
  await db.transaction(async (tx) => {
    const local = await tx.first<Row>(
      `SELECT * FROM ${entry.table} WHERE ${where}`,
      Object.values(key) as SqlValue[],
    );
    await tx.run(
      `INSERT INTO conflicts (table_name, row_key, local_json, server_json, created_at)
         VALUES (?, ?, ?, ?, ?)`,
      [
        entry.table,
        entry.rowKey,
        JSON.stringify(local ?? entry.op),
        server ? JSON.stringify(server) : null,
        new Date().toISOString(),
      ],
    );
    await tx.run('DELETE FROM outbox WHERE seq = ?', [entry.seq]);
    if (server) await upsertRows(tx, entry.table, [server]);
  });
}

type SendOutcome =
  | { type: 'ok'; revision: number | null }
  | { type: 'conflict'; server: Row | null }
  | { type: 'error'; error: PushError };

async function send(api: SyncApi, entry: OutboxEntry): Promise<SendOutcome> {
  const key = keyObject(entry.table, entry.rowKey);
  const op: OutboxOp = entry.op;

  if (op.kind === 'insert') {
    const { error } = await api.insert(entry.table, op.payload);
    if (error) {
      return classifyPushError('insert', error) === 'applied'
        ? { type: 'ok', revision: entry.table === 'journal_entries' ? 1 : null }
        : { type: 'error', error };
    }
    return { type: 'ok', revision: entry.table === 'journal_entries' ? 1 : null };
  }

  if (op.kind === 'update') {
    const result = await api.update(entry.table, key, op.baseRevision, op.patch);
    if (result.error) return { type: 'error', error: result.error };
    if (result.matched) return { type: 'ok', revision: result.revision };
    // Revision moved on (or the row is gone). Maybe it moved because of this
    // very op: sent before a crash, applied, but never acknowledged.
    const server = await api.fetchRow(entry.table, key);
    if (server && alreadyApplied(op.patch, server)) {
      return { type: 'ok', revision: (server.revision as number | undefined) ?? null };
    }
    return { type: 'conflict', server };
  }

  const result = await api.remove(entry.table, key, op.baseRevision);
  if (result.error) return { type: 'error', error: result.error };
  if (result.matched) return { type: 'ok', revision: null };
  const server = await api.fetchRow(entry.table, key);
  // Already gone: the delete is done either way.
  return server ? { type: 'conflict', server } : { type: 'ok', revision: null };
}

/**
 * Pushes queued ops oldest first. Stops at the first retryable failure (later
 * ops may depend on it) and returns how many were applied.
 */
export async function push(
  db: SqlDb,
  api: SyncApi,
  now: () => number = Date.now,
): Promise<{ pushed: number; conflicts: number }> {
  let pushed = 0;
  let conflicts = 0;
  for (;;) {
    const entry = await nextDue(db, now());
    if (!entry) break;
    await markInFlight(db, entry.seq);

    const outcome = await send(api, entry);
    if (outcome.type === 'ok') {
      await ack(db, entry, outcome.revision);
      pushed++;
    } else if (outcome.type === 'conflict') {
      // Never last-write-wins for writing: both versions are kept for the user.
      await recordConflict(db, entry, outcome.server);
      conflicts++;
    } else {
      const failure = classifyPushError(entry.op.kind, outcome.error);
      if (failure === 'applied') {
        await ack(db, entry, null);
        continue;
      }
      await fail(db, entry, failure, now());
      if (failure === 'retry') break;
    }
  }
  return { pushed, conflicts };
}

/** Pulls every table below one shared horizon. */
export async function pull(db: SqlDb, api: SyncApi): Promise<void> {
  const horizon = await api.horizon();
  for (const table of PULL_TABLES) {
    await pullTable({
      table,
      cursor: (await readCursor(db, table)) ?? INITIAL_CURSOR,
      horizon,
      fetchPage: api.pullPage,
      applyPage: (t, rows, next) => applyPulledPage(db, t, rows, next),
    });
  }
}

/**
 * Uploads first, so new attachment rows are queued before the push. Push
 * before pull, so the pull brings back our own writes with their server
 * stamps. Stored objects are deleted after the push has removed their rows.
 */
export async function runSync(db: SqlDb, api: SyncApi, files?: FileApi): Promise<SyncResult> {
  if (files) await uploadPending(db, files);
  const { pushed, conflicts } = await push(db, api);
  if (files) await deleteRemoved(db, files);
  await pull(db, api);
  return { pushed, conflicts, pulled: true };
}
