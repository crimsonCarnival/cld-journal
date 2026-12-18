import { coalesceOutbox, retryDelayMs, type OutboxOp, type PushFailure } from '@journal/core';

import type { LocalTable } from './schema';
import type { SqlDb } from './sql';

export type OutboxEntry = {
  seq: number;
  table: LocalTable;
  rowKey: string;
  op: OutboxOp;
  inFlight: boolean;
  attempts: number;
  nextAttemptAt: number;
};

type OutboxRow = {
  seq: number;
  table_name: LocalTable;
  row_key: string;
  op: string;
  in_flight: number;
  attempts: number;
  next_attempt_at: number;
};

const toEntry = (row: OutboxRow): OutboxEntry => ({
  seq: row.seq,
  table: row.table_name,
  rowKey: row.row_key,
  op: JSON.parse(row.op) as OutboxOp,
  inFlight: row.in_flight === 1,
  attempts: row.attempts,
  nextAttemptAt: row.next_attempt_at,
});

/**
 * Queues a mutation. Call it inside the same transaction as the local write,
 * so a crash can never leave a change on the device that sync does not know about.
 */
export async function enqueue(
  tx: SqlDb,
  table: LocalTable,
  rowKey: string,
  op: OutboxOp,
): Promise<void> {
  const pending = await tx.first<{ seq: number; op: string }>(
    'SELECT seq, op FROM outbox WHERE table_name = ? AND row_key = ? AND in_flight = 0',
    [table, rowKey],
  );
  if (!pending) {
    await tx.run('INSERT INTO outbox (table_name, row_key, op, created_at) VALUES (?, ?, ?, ?)', [
      table,
      rowKey,
      JSON.stringify(op),
      new Date().toISOString(),
    ]);
    return;
  }
  const merged = coalesceOutbox(JSON.parse(pending.op) as OutboxOp, op);
  if (merged === null) {
    await tx.run('DELETE FROM outbox WHERE seq = ?', [pending.seq]);
  } else {
    await tx.run('UPDATE outbox SET op = ? WHERE seq = ?', [JSON.stringify(merged), pending.seq]);
  }
}

/**
 * The next op to push, oldest first. Strict FIFO: if the oldest op is waiting
 * out a backoff, nothing behind it goes either, because later ops may depend
 * on it (a tag link on an entry that has not been created yet). Rejected ops
 * are parked for the user and skipped.
 */
export async function nextDue(db: SqlDb, now: number): Promise<OutboxEntry | null> {
  const row = await db.first<OutboxRow>(
    `SELECT seq, table_name, row_key, op, in_flight, attempts, next_attempt_at
       FROM outbox WHERE last_error IS NOT 'rejected' ORDER BY seq LIMIT 1`,
  );
  if (!row || row.next_attempt_at > now) return null;
  return toEntry(row);
}

/**
 * Marks an op as sent. From here on its outcome is unknown until acked, so
 * new edits queue beside it instead of being merged into it. It stays in
 * flight across restarts and is simply sent again: inserts are idempotent and
 * the sync engine recognises an update the server already applied.
 */
export async function markInFlight(db: SqlDb, seq: number): Promise<void> {
  await db.run('UPDATE outbox SET in_flight = 1 WHERE seq = ?', [seq]);
}

/**
 * Removes an op the server accepted. `newRevision` is the row's revision
 * after the write: the local row and any op queued behind this one are
 * rebased onto it, or that op would conflict with our own earlier write.
 */
export async function ack(
  db: SqlDb,
  entry: Pick<OutboxEntry, 'seq' | 'table' | 'rowKey'>,
  newRevision: number | null,
): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.run('DELETE FROM outbox WHERE seq = ?', [entry.seq]);
    if (newRevision === null) return;
    await tx.run(
      `UPDATE outbox SET op = json_set(op, '$.baseRevision', ?)
         WHERE table_name = ? AND row_key = ? AND in_flight = 0
           AND json_extract(op, '$.kind') IN ('update', 'delete')`,
      [newRevision, entry.table, entry.rowKey],
    );
    if (entry.table === 'journal_entries') {
      const [id] = JSON.parse(entry.rowKey) as [string];
      await tx.run('UPDATE journal_entries SET revision = ? WHERE id = ?', [newRevision, id]);
    }
  });
}

/** Records a failed push: backs off a retryable one, parks a rejected one. */
export async function fail(
  db: SqlDb,
  entry: Pick<OutboxEntry, 'seq' | 'attempts'>,
  outcome: Exclude<PushFailure, 'applied'>,
  now: number,
): Promise<void> {
  const attempts = entry.attempts + 1;
  await db.run(
    'UPDATE outbox SET attempts = ?, next_attempt_at = ?, last_error = ? WHERE seq = ?',
    [attempts, now + retryDelayMs(attempts), outcome, entry.seq],
  );
}

/**
 * When the op at the head of the queue (the one nextDue looks at) may be
 * retried, or null when nothing is waiting. Lets a client schedule the next
 * push instead of waiting for an unrelated trigger.
 */
export async function nextAttemptAt(db: SqlDb): Promise<number | null> {
  const row = await db.first<{ next_attempt_at: number }>(
    `SELECT next_attempt_at FROM outbox WHERE last_error IS NOT 'rejected' ORDER BY seq LIMIT 1`,
  );
  return row?.next_attempt_at ?? null;
}

/**
 * Changes made on this device that the server does not have yet: queued row
 * changes, files still to upload and stored files still to delete. Sign-out
 * warns with this number, so leaving any of them out would lose data silently.
 */
export async function unsyncedCount(db: SqlDb): Promise<number> {
  const row = await db.first<{ n: number }>(
    `SELECT (SELECT count(*) FROM outbox)
          + (SELECT count(*) FROM attachment_files WHERE upload_state = 'pending')
          + (SELECT count(*) FROM storage_deletions) AS n`,
  );
  return row?.n ?? 0;
}

/** Row keys of a table with a local change still waiting to be pushed. */
export async function pendingKeys(db: SqlDb, table: LocalTable): Promise<Set<string>> {
  const rows = await db.all<{ row_key: string }>(
    'SELECT DISTINCT row_key FROM outbox WHERE table_name = ?',
    [table],
  );
  return new Set(rows.map((r) => r.row_key));
}
