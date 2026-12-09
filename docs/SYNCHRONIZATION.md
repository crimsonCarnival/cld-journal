# Synchronization

Status: **design draft**. Nothing below is implemented yet. The schema
groundwork (client UUIDs, server revisions, soft-delete tombstones) landed in
milestone 1. The engine is built in milestones 2 and 6.

## Model

- Supabase Postgres is authoritative. Each device keeps a full SQLite cache of
  the signed-in account's rows.
- All writes go to SQLite first, in the same local transaction as an entry in
  a durable **outbox** (mutation queue). The UI never waits on the network.
- Sync runs at launch, on reconnection, on foreground and on manual request.
  It is not promised to run in the background.

Sync is two independent problems, solved differently.

### 1. Conflict detection (push): per-row optimistic concurrency

Each outbox mutation carries the `revision` it was based on. The server applies
it only if `revision` still matches. Otherwise it rejects the write, and the
client fetches the server row.

- **Content fields** (`title`, `content_json`): never last-write-wins. On a
  conflict the client keeps both versions (the local one as a conflict copy)
  and asks the user to choose or merge.
- **Metadata** (favorite, mood, tags, emotions): open question for milestone 6. Today any update bumps `revision`, so a favorite toggle on device 1 shows
  up as a conflict on device 2. That's conservative: no data loss, but extra
  prompts. A field-level merge for metadata may replace this.
- Inserts are idempotent: the client generates the UUID, so a retried insert
  hits the primary key instead of creating a duplicate.

### 2. Change discovery (pull): incremental cursor

**Trap:** `updated_at > :last_seen` (or a plain sequence number) silently
loses rows. Transactions do not commit in the order their timestamps or
sequence values were assigned. If txn T1 takes seq 41 and commits after T2
(seq 42) has been pulled, the cursor is already past 41. T1's row never
syncs, and nothing reports an error.

**Planned fix:** every write stamps the row with a `bigint` change sequence.
Each pull returns rows with `seq > cursor`, plus a new cursor capped at the
oldest still-running transaction, taken from `pg_snapshot_xmin(pg_current_snapshot())`
inside a SECURITY INVOKER RPC. Rows from in-flight transactions are therefore
picked up by the next pull instead of being skipped. The alternative is to
overlap each pull window and deduplicate by `(id, revision)`. Choosing between
them needs a concurrency test harness in milestone 6.

### Deletes

Deletes are soft (`deleted_at` set, row kept as a tombstone) so other devices
learn about them via the normal pull and cannot resurrect them. Permanent
deletion from the trash is a hard `DELETE`, which needs its own tombstone
record (milestone 6) before it can be safe across devices.

### Account isolation

The SQLite cache is keyed to one user. On logout or account switch, local data
is wiped after warning about any unsynced outbox entries (spec §20).

## Test plan (milestone 6)

Two simulated devices, an interrupted network, a restart mid-push, concurrent
edits of the same entry, delete vs. edit, and the commit-order race above
reproduced with two concurrent transactions.
