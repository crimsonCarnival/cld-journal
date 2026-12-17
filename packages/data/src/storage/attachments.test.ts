import { beforeEach, describe, expect, it } from 'vitest';

import {
  ackDeletions,
  addAttachment,
  dueDeletions,
  dueUploads,
  failUpload,
  listAttachments,
  markUploaded,
  nextFileAttemptAt,
  removeAttachment,
  retryUpload,
  setLocalName,
} from './attachments';
import { createEntry, deletePermanently, listEntries } from './entries';
import { unsyncedCount } from './outbox';
import { migrate } from './schema';
import { searchEntries } from './search';
import type { SqlDb } from './sql';
import { openTestDb } from './test-db';

const USER = '00000000-0000-4000-8000-000000000001';
const ENTRY = '00000000-0000-4000-8000-0000000000e1';
const FILE = '00000000-0000-4000-8000-0000000000a1';

let db: SqlDb;
beforeEach(async () => {
  db = openTestDb();
  await migrate(db);
  await createEntry(db, {
    id: ENTRY,
    journalAt: '2026-12-16T10:00:00Z',
    entryTimezone: 'UTC',
    title: 'Trip',
  });
});

const outbox = () =>
  db.all<{ table_name: string; op: string }>('SELECT table_name, op FROM outbox ORDER BY seq');

const PATH = `${USER}/${FILE}/Viaje_a_Mexico.jpg`;
const uploaded = (id = FILE) => markUploaded(db, { id, storagePath: PATH });

const add = (overrides: Partial<Parameters<typeof addAttachment>[1]> = {}) =>
  addAttachment(db, {
    id: FILE,
    userId: USER,
    entryId: ENTRY,
    originalFilename: 'Viaje a México.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 1200,
    localName: 'a1.jpg',
    ...overrides,
  });

describe('adding', () => {
  it('stores the file as pending and queues nothing for the server yet', async () => {
    const attachment = await add();
    expect(attachment.uploadState).toBe('pending');
    expect(attachment.storagePath).toBe(`${USER}/${FILE}/Viaje_a_Mexico.jpg`);
    expect(attachment.originalFilename).toBe('Viaje a México.jpg');
    expect((await outbox()).map((r) => r.table_name)).toEqual(['journal_entries']);
    expect(await unsyncedCount(db)).toBe(2); // the entry and the file
  });

  it('makes the entry findable by file name', async () => {
    await add();
    const found = await searchEntries(db, 'mexico');
    expect(found.map((e) => e.id)).toEqual([ENTRY]);
  });
});

describe('uploading', () => {
  it('queues the metadata row only after the bytes are stored', async () => {
    await add();
    expect(await dueUploads(db, Date.now())).toHaveLength(1);
    await uploaded();
    expect(await dueUploads(db, Date.now())).toHaveLength(0);
    const ops = await outbox();
    expect(ops.map((r) => r.table_name)).toEqual(['journal_entries', 'attachments']);
    const insert = JSON.parse(ops[1]!.op) as { kind: string; payload: Record<string, unknown> };
    expect(insert.kind).toBe('insert');
    expect(insert.payload).toMatchObject({ id: FILE, entry_id: ENTRY, size_bytes: 1200 });
    expect((await listAttachments(db, ENTRY))[0]!.uploadState).toBe('uploaded');
  });

  it('is safe to mark uploaded twice', async () => {
    await add();
    await uploaded();
    await uploaded();
    expect((await outbox()).filter((r) => r.table_name === 'attachments')).toHaveLength(1);
  });

  it('backs off after a retryable failure', async () => {
    await add();
    const now = Date.now();
    const [due] = await dueUploads(db, now);
    await failUpload(db, due!, 'retry', now);
    expect(await dueUploads(db, now)).toHaveLength(0);
    expect(await dueUploads(db, now + 10 * 60_000)).toHaveLength(1);
  });

  it('parks a refused file until the user retries it', async () => {
    await add();
    const now = Date.now();
    const [due] = await dueUploads(db, now);
    await failUpload(db, due!, 'rejected', now);
    expect((await listAttachments(db, ENTRY))[0]!.uploadState).toBe('failed');
    expect(await dueUploads(db, now + 24 * 3_600_000)).toHaveLength(0);
    await retryUpload(db, FILE);
    expect(await dueUploads(db, now)).toHaveLength(1);
  });
});

describe('removing', () => {
  it('removes a file not uploaded yet, still deleting any stored copy', async () => {
    await add();
    expect(await removeAttachment(db, FILE)).toEqual(['a1.jpg']);
    expect(await listAttachments(db, ENTRY)).toEqual([]);
    // No row ever queued, so none to delete on the server...
    expect((await outbox()).map((r) => r.table_name)).toEqual(['journal_entries']);
    // ...but an upload may have stored the bytes just before a crash.
    expect((await dueDeletions(db, Date.now())).map((d) => d.storagePath)).toEqual([PATH]);
  });

  it('deletes an object whose attachment was removed while it uploaded', async () => {
    await add();
    await removeAttachment(db, FILE);
    await ackDeletions(db, [PATH]); // the deletion ran before the upload finished
    await uploaded();
    expect((await outbox()).map((r) => r.table_name)).toEqual(['journal_entries']);
    expect((await dueDeletions(db, Date.now())).map((d) => d.storagePath)).toEqual([PATH]);
  });

  it('cancels a queued insert and schedules the stored object for deletion', async () => {
    await add();
    await uploaded();
    await removeAttachment(db, FILE);
    // insert + delete of a row the server never saw cancel out.
    expect((await outbox()).map((r) => r.table_name)).toEqual(['journal_entries']);
    const deletions = await dueDeletions(db, Date.now());
    expect(deletions.map((d) => d.storagePath)).toEqual([`${USER}/${FILE}/Viaje_a_Mexico.jpg`]);
    expect(await unsyncedCount(db)).toBe(2); // the entry and the object deletion
    await ackDeletions(db, [deletions[0]!.storagePath]);
    expect(await dueDeletions(db, Date.now())).toEqual([]);
  });

  it('handles files that arrived from another device', async () => {
    await db.run(
      `INSERT INTO attachments (id, entry_id, storage_path, mime_type, original_filename,
         size_bytes, created_at, updated_at, change_txid, change_seq)
       VALUES (?, ?, ?, 'application/pdf', 'scan.pdf', 10, 'x', 'x', '1', 1)`,
      [FILE, ENTRY, `${USER}/${FILE}/scan.pdf`],
    );
    expect((await listAttachments(db, ENTRY))[0]).toMatchObject({
      uploadState: 'uploaded',
      localName: null,
    });
    await setLocalName(db, FILE, 'a1.pdf');
    expect((await listAttachments(db, ENTRY))[0]!.localName).toBe('a1.pdf');
    await removeAttachment(db, FILE);
    const ops = await outbox();
    expect(JSON.parse(ops.at(-1)!.op)).toMatchObject({ kind: 'delete' });
  });

  it('cleans up every attachment when the entry is deleted forever', async () => {
    await add();
    await uploaded();
    await add({ id: '00000000-0000-4000-8000-0000000000a2', localName: 'a2.jpg' });
    await deletePermanently(db, ENTRY);
    expect(await listAttachments(db, ENTRY)).toEqual([]);
    // Entry never reached the server, so all its queued rows cancel out.
    expect(await outbox()).toEqual([]);
    // Uploaded and pending alike: a pending upload may already be stored.
    expect(await dueDeletions(db, Date.now())).toHaveLength(2);
    expect(await searchEntries(db, 'mexico')).toEqual([]);
  });
});

describe('filtering', () => {
  it('finds entries that have a live attachment', async () => {
    const OTHER = '00000000-0000-4000-8000-0000000000e2';
    await createEntry(db, { id: OTHER, journalAt: '2026-12-15T10:00:00Z', entryTimezone: 'UTC' });
    const ids = async () => (await listEntries(db, { withAttachments: true })).map((e) => e.id);
    expect(await ids()).toEqual([]);
    await add();
    expect(await ids()).toEqual([ENTRY]);
    await removeAttachment(db, FILE);
    expect(await ids()).toEqual([]);
  });
});

describe('nextFileAttemptAt', () => {
  it('is null while no file transfer is waiting', async () => {
    expect(await nextFileAttemptAt(db)).toBeNull();
    await add();
    await uploaded();
    expect(await nextFileAttemptAt(db)).toBeNull();
  });

  it('says when a backed-off upload may be retried', async () => {
    await add();
    const now = Date.now();
    await failUpload(db, (await dueUploads(db, now))[0]!, 'retry', now);
    const at = await nextFileAttemptAt(db);
    expect(at).toBeGreaterThan(now);
    expect(await dueUploads(db, at!)).toHaveLength(1);
  });

  it('ignores an upload parked for the user', async () => {
    await add();
    const now = Date.now();
    await failUpload(db, (await dueUploads(db, now))[0]!, 'rejected', now);
    expect(await nextFileAttemptAt(db)).toBeNull();
  });

  it('takes the earliest of uploads and stored-file deletions', async () => {
    await add();
    await db.run('UPDATE attachment_files SET next_attempt_at = 9000');
    await db.run('INSERT INTO storage_deletions (storage_path, next_attempt_at) VALUES (?, ?)', [
      'u/f/old.jpg',
      5000,
    ]);
    expect(await nextFileAttemptAt(db)).toBe(5000);
  });
});
