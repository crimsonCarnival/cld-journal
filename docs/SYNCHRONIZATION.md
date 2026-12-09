# Synchronization

Status: **implemented in milestone 2** (server contract, push/pull engine,
outbox, conflict capture). Milestone 6 adds the conflict-resolution UI and a
multi-device test harness.

## Model

- Supabase Postgres is authoritative. Each device keeps a SQLite cache of the
  signed-in account's rows, one file per account (`journal-<userId>.db`).
- Every write goes to SQLite first, in the same local transaction as an
  **outbox** op. The UI never waits on the network.
- Sync (push, then pull) runs when the database opens, when the app returns
  to the foreground, when the network comes back, two seconds after a local
  write, and from **Settings → Sync now**. It is single-flight: a request
  during a sync queues one more run. Nothing runs in the background.

| Piece                                   | Where                                                          |
| --------------------------------------- | -------------------------------------------------------------- |
| Change stamps, tombstones, pull RPCs    | `supabase/migrations/*_sync_contract.sql`                      |
| Pure rules (ordering, paging, backoff…) | `packages/core/src/sync.ts`                                    |
| Outbox, applying pulled rows            | `mobile/src/storage/outbox.ts`, `mobile/src/storage/remote.ts` |
| Push/pull engine                        | `mobile/src/services/sync-engine.ts`                           |
| Triggers, status                        | `mobile/src/services/data-provider.tsx`                        |

## Pull: change discovery

**Trap:** `updated_at > :last_seen`, or a plain sequence number, silently
loses rows. Transactions don't commit in the order their timestamps or
sequence values were assigned. If T1 takes seq 41 and commits after T2 (seq 42)
has been pulled, the cursor is already past 41, and T1's row never syncs.

**Solution:** every synced row is stamped by trigger with the writing
transaction's id (`change_txid xid8`) and a sequence number (`change_seq`).
A sync first calls `sync_horizon()`, which returns
`pg_snapshot_xmin(pg_current_snapshot())`: the oldest transaction still
running. Every transaction below it has finished. `sync_pull(table, cursor,
horizon)` returns rows with `(change_txid, change_seq) > cursor` and
`change_txid < horizon`, so a row from a slow transaction is picked up by a
later sync instead of being skipped. One horizon is shared by all tables in a
sync, which also makes the pull a consistent snapshot as of that moment.

The client stores each page and its new cursor in **one** SQLite
transaction. Tables are pulled parents first, tombstones last. txids are
compared as BigInt (they are 64-bit).

The local cache has **no foreign keys**. A child row can arrive before its
parent: an entry updated after the horizon arrives on the next sync, while
its tag link may already be below it. The server enforces integrity.

## Push: conflict detection

The outbox is pushed **strictly in order**. If the oldest op is backing off,
nothing behind it is sent, because it may be a dependency (an entry that a tag
link needs). An op the server will never accept (`rejected`: RLS, constraint,
bad data) is parked and skipped, not retried forever.

- **Inserts** are idempotent: the client generates the UUID, so a retried
  insert hits the primary key (`23505`), which counts as success.
- **Updates and deletes** of revisioned rows (`journal_entries`) carry the
  revision they were based on and only apply if it still matches
  (`.eq('revision', base)`). Zero rows matched means one of two things:
  - the server row already holds every value in the patch: our own write,
    sent before a crash but never acknowledged. It counts as success.
  - another device changed the row first: a **conflict**.
- **Conflicts are never last-write-wins.** The local version is saved to the
  `conflicts` table, the server version becomes the live row, and nothing on
  the server is overwritten. The resolution UI arrives in milestone 6.
- **Non-revisioned tables** (preferences, profile, tags, link rows) are
  last-write-wins. They hold settings and links, never writing.
- After an update is acknowledged, any op queued behind it for the same row
  is rebased onto the new revision. Otherwise it would conflict with our own
  earlier write.
- Retry delay: exponential from 2 s, capped at 5 min, with full jitter.

### Outbox coalescing

The outbox holds at most one **pending** op per row: a new edit is merged into
it (`coalesceOutbox` in `@journal/core`). An op already sent (`in_flight`)
has an unknown outcome and is never modified; a new op queues beside it. An
in-flight op survives restarts and is simply sent again (see idempotency
above).

### Pulled rows vs. local edits

A pulled row is **not** applied over a row that still has a queued local op.
The push for that op will hit a revision conflict, and the engine then
fetches the server row, so the remote change is not lost.

## Deletes

- **Soft delete** (trash): `deleted_at` is set and travels like any update.
- **Hard delete** (empty trash, untag, remove an emotion) leaves a row in
  `sync_tombstones` (written by trigger; clients cannot insert). A tombstone
  only removes a local row **older** than the delete, so a row deleted and then
  re-created with the same key (untag, retag) survives. Deleting a whole
  account leaves no tombstones.

## Account isolation

One SQLite file per account. An explicit sign-out warns about unsynced
changes, then deletes the file. An expired or revoked session only closes it,
so a token problem never destroys unsynced work.

## Known limits (milestone 6)

- The commit-order race needs two concurrent connections to reproduce; pgTAP
  runs in one transaction. M6 adds a harness with two simulated devices,
  interrupted networks, a restart mid-push, and concurrent edits.
- Metadata edits (favorite, mood) bump `revision`, so a favorite toggled on
  two devices shows up as a conflict. Conservative (no loss), but noisy. A
  field-level merge may replace this.
- Parked (rejected) ops have no UI yet beyond the unsynced count.
