// Platform-agnostic sync rules (docs/SYNCHRONIZATION.md). The mobile app
// supplies the I/O (Supabase RPCs, SQLite); everything here is pure so it can
// be tested without a device or a server.
import { z } from 'zod';

/** Tables pulled each sync, in apply order: parents before children, tombstones last. */
export const PULL_TABLES = [
  'profiles',
  'user_preferences',
  'tags',
  'journal_entries',
  'entry_tags',
  'entry_emotions',
  'attachments',
  'sync_tombstones',
] as const;
export type PullTable = (typeof PULL_TABLES)[number];

/** Position of a change: the writing transaction (xid8, as text) and a sequence inside it. */
export type ChangeStamp = { txid: string; seq: number };

/** Cursor before the first pull. xid8 0 is below every real transaction. */
export const INITIAL_CURSOR: ChangeStamp = { txid: '0', seq: 0 };

/**
 * Orders two change stamps. xid8 is a 64-bit value, so it is compared as a
 * BigInt: a JS number loses precision above 2^53 and string order is wrong
 * ("9" > "10").
 */
export function compareChange(a: ChangeStamp, b: ChangeStamp): number {
  const ta = BigInt(a.txid);
  const tb = BigInt(b.txid);
  if (ta !== tb) return ta < tb ? -1 : 1;
  return a.seq - b.seq;
}

/** Shape returned by `public.sync_pull`. Row contents are validated per table by the caller. */
export const pullPageSchema = z.object({
  rows: z.array(z.record(z.string(), z.unknown())),
  has_more: z.boolean(),
  next_txid: z.string(),
  next_seq: z.number().int(),
});
export type PullPage = z.infer<typeof pullPageSchema>;

export type PullTableOptions = {
  table: PullTable;
  cursor: ChangeStamp;
  /** From `sync_horizon()`, taken once per sync and shared by all tables. */
  horizon: string;
  fetchPage: (table: PullTable, after: ChangeStamp, horizon: string) => Promise<unknown>;
  /**
   * Must store the rows AND the new cursor in one local transaction. If they
   * were saved separately, a crash in between would either skip rows (cursor
   * saved first) or re-apply them (rows saved first; harmless but wasteful).
   */
  applyPage: (table: PullTable, rows: PullPage['rows'], next: ChangeStamp) => Promise<void>;
};

/** Pulls every page of one table and returns the final cursor. */
export async function pullTable(options: PullTableOptions): Promise<ChangeStamp> {
  const { table, horizon, fetchPage, applyPage } = options;
  let cursor = options.cursor;
  for (;;) {
    const page = pullPageSchema.parse(await fetchPage(table, cursor, horizon));
    const next = { txid: page.next_txid, seq: page.next_seq };
    if (page.rows.length > 0) await applyPage(table, page.rows, next);
    if (!page.has_more) return next;
    if (compareChange(next, cursor) <= 0) {
      // A page that does not advance the cursor would loop forever.
      throw new Error(`sync_pull(${table}) did not advance the cursor`);
    }
    cursor = next;
  }
}

/**
 * A hard delete (tombstone) only removes the local row if the row is older
 * than the delete. Otherwise a row that was deleted and then re-created with
 * the same key (untag, then tag again) would be removed by the stale tombstone.
 */
export function tombstoneApplies(localRow: ChangeStamp | null, tombstone: ChangeStamp): boolean {
  return localRow !== null && compareChange(localRow, tombstone) < 0;
}

// ---------------------------------------------------------------------------
// Push
// ---------------------------------------------------------------------------

/**
 * baseRevision is the server revision the change was made against, or null
 * for tables without one (preferences, profile, join rows), which are
 * last-write-wins: they hold settings and links, never writing.
 */
export type OutboxOp =
  | { kind: 'insert'; payload: Record<string, unknown> }
  | { kind: 'update'; baseRevision: number | null; patch: Record<string, unknown> }
  | { kind: 'delete'; baseRevision: number | null };

/**
 * Merges a new local mutation into the one already queued for the same row,
 * so the outbox holds at most one pending op per row. `queued` has not been
 * sent yet (ops in flight are never coalesced). Returns null when the two
 * cancel out and nothing needs to reach the server.
 */
export function coalesceOutbox(queued: OutboxOp, next: OutboxOp): OutboxOp | null {
  switch (queued.kind) {
    case 'insert':
      // The server has never seen this row: send one insert with the final values.
      if (next.kind === 'update') {
        return { kind: 'insert', payload: { ...queued.payload, ...next.patch } };
      }
      if (next.kind === 'delete') return null;
      break;
    case 'update':
      // Keep the FIRST base revision: it is what the user's edits were made
      // against, so an edit from another device in between is still a conflict.
      if (next.kind === 'update') {
        return {
          kind: 'update',
          baseRevision: queued.baseRevision,
          patch: { ...queued.patch, ...next.patch },
        };
      }
      if (next.kind === 'delete') return { kind: 'delete', baseRevision: queued.baseRevision };
      break;
    case 'delete':
      // Only rows the server has can have a queued delete (a never-synced row
      // hits insert + delete = null instead), so re-creating it (untag, then
      // tag again) leaves the server as it is.
      if (next.kind === 'insert') return null;
      break;
  }
  throw new Error(`Cannot queue ${next.kind} after ${queued.kind} for the same row`);
}

export type PushFailure = 'applied' | 'retry' | 'rejected';

/** A PostgREST / network error, reduced to what classification needs. */
export type PushError = { code?: string; status?: number };

/**
 * Decides what a failed push means. 'applied': the server already has it (a
 * retried insert). 'retry': transient, back off and try again. 'rejected': the
 * server will never accept it; surface it instead of retrying forever.
 */
export function classifyPushError(op: OutboxOp['kind'], error: PushError): PushFailure {
  const { code, status } = error;
  if (code === '23505' && op === 'insert') return 'applied';
  // Expired JWT: the client refreshes the session, then retries.
  if (code === 'PGRST301' || status === 401) return 'retry';
  if (code?.startsWith('22') || code?.startsWith('23') || code === '42501') return 'rejected';
  if (status === undefined || status === 0 || status === 408 || status === 429) return 'retry';
  if (status >= 500) return 'retry';
  return 'rejected';
}

const RETRY_BASE_MS = 2_000;
const RETRY_CAP_MS = 5 * 60_000;

/**
 * Delay before retry number `attempts` (1-based): exponential with "full
 * jitter", so devices that went offline together do not retry in lockstep.
 */
export function retryDelayMs(attempts: number, random: () => number = Math.random): number {
  const ceiling = Math.min(RETRY_CAP_MS, RETRY_BASE_MS * 2 ** Math.max(0, attempts - 1));
  return Math.max(1_000, Math.round(random() * ceiling));
}
