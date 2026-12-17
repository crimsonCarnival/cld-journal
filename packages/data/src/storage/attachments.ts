import {
  attachmentStoragePath,
  cleanAttachmentName,
  retryDelayMs,
  type AttachmentMimeType,
} from '@journal/core';

import { enqueue } from './outbox';
import { rowKey } from './schema';
import type { SqlDb } from './sql';

// Attachment metadata syncs through the outbox like any row; the bytes do not.
// A file is copied into the app's own folder when added, uploaded by its own
// queue (attachment_files), and only then is the metadata row queued, so the
// server never holds a row that points at a missing object. See
// docs/ATTACHMENTS.md.

export type UploadState = 'pending' | 'uploaded' | 'failed';

export type Attachment = {
  id: string;
  entryId: string;
  storagePath: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  createdAt: string;
  /** File name inside the app's attachment folder, or null if not on this device. */
  localName: string | null;
  /** `failed`: the server refused the file; it will not be retried. */
  uploadState: UploadState;
};

type Row = {
  id: string;
  entry_id: string;
  storage_path: string;
  original_filename: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  created_at: string;
  local_name: string | null;
  upload_state: 'pending' | 'uploaded' | null;
  last_error: string | null;
};

const SELECT = `SELECT a.id, a.entry_id, a.storage_path, a.original_filename, a.mime_type,
       a.size_bytes, a.width, a.height, a.created_at,
       f.local_name, f.upload_state, f.last_error
  FROM attachments a LEFT JOIN attachment_files f ON f.attachment_id = a.id`;

const toAttachment = (row: Row): Attachment => ({
  id: row.id,
  entryId: row.entry_id,
  storagePath: row.storage_path,
  originalFilename: row.original_filename,
  mimeType: row.mime_type,
  sizeBytes: row.size_bytes,
  width: row.width,
  height: row.height,
  createdAt: row.created_at,
  localName: row.local_name,
  uploadState:
    row.upload_state === 'pending'
      ? row.last_error === 'rejected'
        ? 'failed'
        : 'pending'
      : 'uploaded',
});

export type NewAttachment = {
  id: string;
  userId: string;
  entryId: string;
  originalFilename: string;
  mimeType: AttachmentMimeType;
  sizeBytes: number;
  width?: number | null;
  height?: number | null;
  /** The copy already written into the app's attachment folder. */
  localName: string;
};

/** Records a file the user attached. Nothing reaches the server until it uploads. */
export async function addAttachment(db: SqlDb, input: NewAttachment): Promise<Attachment> {
  const now = new Date().toISOString();
  const name = cleanAttachmentName(input.originalFilename);
  const storagePath = attachmentStoragePath(input.userId, input.id, name);
  await db.transaction(async (tx) => {
    await tx.run(
      `INSERT INTO attachments (id, entry_id, storage_path, mime_type, original_filename,
         size_bytes, width, height, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.id,
        input.entryId,
        storagePath,
        input.mimeType,
        name,
        input.sizeBytes,
        input.width ?? null,
        input.height ?? null,
        now,
        now,
      ],
    );
    await tx.run(
      `INSERT INTO attachment_files (attachment_id, local_name, upload_state) VALUES (?, ?, 'pending')`,
      [input.id, input.localName],
    );
  });
  return (await getAttachment(db, input.id))!;
}

export async function getAttachment(db: SqlDb, id: string): Promise<Attachment | null> {
  const row = await db.first<Row>(`${SELECT} WHERE a.id = ?`, [id]);
  return row ? toAttachment(row) : null;
}

/** An entry's live attachments, oldest first. */
export async function listAttachments(db: SqlDb, entryId: string): Promise<Attachment[]> {
  const rows = await db.all<Row>(
    `${SELECT} WHERE a.entry_id = ? AND a.deleted_at IS NULL ORDER BY a.created_at, a.id`,
    [entryId],
  );
  return rows.map(toAttachment);
}

/** Remembers where a file downloaded from the server was saved. */
export async function setLocalName(db: SqlDb, id: string, localName: string): Promise<void> {
  await db.run(
    `INSERT INTO attachment_files (attachment_id, local_name, upload_state)
       VALUES (?, ?, 'uploaded')
     ON CONFLICT (attachment_id) DO UPDATE SET local_name = excluded.local_name`,
    [id, localName],
  );
}

export type DueUpload = Pick<Attachment, 'id' | 'storagePath' | 'mimeType'> & {
  localName: string;
  attempts: number;
};

/** Files waiting to upload whose backoff has passed. Refused files are skipped. */
export async function dueUploads(db: SqlDb, now: number): Promise<DueUpload[]> {
  const rows = await db.all<{
    id: string;
    storage_path: string;
    mime_type: string;
    local_name: string;
    attempts: number;
  }>(
    `SELECT a.id, a.storage_path, a.mime_type, f.local_name, f.attempts
       FROM attachment_files f JOIN attachments a ON a.id = f.attachment_id
      WHERE f.upload_state = 'pending' AND f.last_error IS NOT 'rejected'
        AND f.local_name IS NOT NULL AND f.next_attempt_at <= ?
      ORDER BY a.created_at, a.id`,
    [now],
  );
  return rows.map((r) => ({
    id: r.id,
    storagePath: r.storage_path,
    mimeType: r.mime_type,
    localName: r.local_name,
    attempts: r.attempts,
  }));
}

/**
 * The bytes are stored: queue the metadata row, in the same transaction, so
 * a crash between the two can only repeat the (idempotent) upload. If the
 * attachment was removed while it uploaded, nothing is queued and the object
 * just stored is scheduled for deletion instead.
 */
export async function markUploaded(
  db: SqlDb,
  upload: Pick<DueUpload, 'id' | 'storagePath'>,
): Promise<void> {
  const { id, storagePath } = upload;
  await db.transaction(async (tx) => {
    const row = await tx.first<{
      entry_id: string;
      storage_path: string;
      mime_type: string;
      original_filename: string;
      size_bytes: number;
      width: number | null;
      height: number | null;
    }>(
      `SELECT entry_id, storage_path, mime_type, original_filename, size_bytes, width, height
         FROM attachments WHERE id = ?`,
      [id],
    );
    const file = await tx.first<{ upload_state: string }>(
      'SELECT upload_state FROM attachment_files WHERE attachment_id = ?',
      [id],
    );
    if (!file || !row) {
      await tx.run('DELETE FROM attachment_files WHERE attachment_id = ?', [id]);
      await tx.run('INSERT OR IGNORE INTO storage_deletions (storage_path) VALUES (?)', [
        storagePath,
      ]);
      return;
    }
    if (file.upload_state !== 'pending') return;
    await tx.run(
      `UPDATE attachment_files SET upload_state = 'uploaded', attempts = 0,
         next_attempt_at = 0, last_error = NULL WHERE attachment_id = ?`,
      [id],
    );
    await enqueue(tx, 'attachments', rowKey('attachments', { id }), {
      kind: 'insert',
      payload: { id, ...row },
    });
  });
}

export async function failUpload(
  db: SqlDb,
  upload: Pick<DueUpload, 'id' | 'attempts'>,
  outcome: 'retry' | 'rejected',
  now: number,
): Promise<void> {
  const attempts = upload.attempts + 1;
  await db.run(
    `UPDATE attachment_files SET attempts = ?, next_attempt_at = ?, last_error = ?
      WHERE attachment_id = ?`,
    [attempts, now + retryDelayMs(attempts), outcome, upload.id],
  );
}

/** Tries a refused or backed-off upload again now. */
export async function retryUpload(db: SqlDb, id: string): Promise<void> {
  await db.run(
    `UPDATE attachment_files SET attempts = 0, next_attempt_at = 0, last_error = NULL
      WHERE attachment_id = ? AND upload_state = 'pending'`,
    [id],
  );
}

/**
 * Removes attachments inside a transaction and returns the local file names
 * to delete from the device once it commits. The stored object is always
 * scheduled for deletion, even for a file not marked uploaded yet: an upload
 * may have stored it just before a crash, and deleting a missing object
 * succeeds. The row delete is queued only for rows the server may have.
 */
export async function removeAttachmentsInTransaction(
  tx: SqlDb,
  where: { id: string } | { entryId: string },
): Promise<string[]> {
  const rows = await tx.all<{
    id: string;
    storage_path: string;
    local_name: string | null;
    upload_state: string | null;
  }>(
    `SELECT a.id, a.storage_path, f.local_name, f.upload_state
       FROM attachments a LEFT JOIN attachment_files f ON f.attachment_id = a.id
      WHERE ${'id' in where ? 'a.id' : 'a.entry_id'} = ?`,
    ['id' in where ? where.id : where.entryId],
  );
  const localNames: string[] = [];
  for (const row of rows) {
    if (row.local_name) localNames.push(row.local_name);
    if (row.upload_state !== 'pending') {
      await enqueue(tx, 'attachments', rowKey('attachments', { id: row.id }), {
        kind: 'delete',
        baseRevision: null,
      });
    }
    await tx.run('INSERT OR IGNORE INTO storage_deletions (storage_path) VALUES (?)', [
      row.storage_path,
    ]);
    await tx.run('DELETE FROM attachment_files WHERE attachment_id = ?', [row.id]);
    await tx.run('DELETE FROM attachments WHERE id = ?', [row.id]);
  }
  return localNames;
}

export const removeAttachment = (db: SqlDb, id: string) =>
  db.transaction((tx) => removeAttachmentsInTransaction(tx, { id }));

export type DueDeletion = { storagePath: string; attempts: number };

export async function dueDeletions(db: SqlDb, now: number): Promise<DueDeletion[]> {
  const rows = await db.all<{ storage_path: string; attempts: number }>(
    'SELECT storage_path, attempts FROM storage_deletions WHERE next_attempt_at <= ? ORDER BY storage_path',
    [now],
  );
  return rows.map((r) => ({ storagePath: r.storage_path, attempts: r.attempts }));
}

export async function ackDeletions(db: SqlDb, paths: string[]): Promise<void> {
  await db.transaction(async (tx) => {
    for (const path of paths) {
      await tx.run('DELETE FROM storage_deletions WHERE storage_path = ?', [path]);
    }
  });
}

export async function failDeletions(db: SqlDb, due: DueDeletion[], now: number): Promise<void> {
  await db.transaction(async (tx) => {
    for (const { storagePath, attempts } of due) {
      await tx.run(
        'UPDATE storage_deletions SET attempts = ?, next_attempt_at = ? WHERE storage_path = ?',
        [attempts + 1, now + retryDelayMs(attempts + 1), storagePath],
      );
    }
  });
}

/**
 * When the earliest backed-off file transfer (an upload dueUploads will
 * pick up, or a stored-file deletion) may be tried again; null when none is
 * waiting. Parked uploads wait for the user and are left out.
 */
export async function nextFileAttemptAt(db: SqlDb): Promise<number | null> {
  const row = await db.first<{ at: number | null }>(
    `SELECT min(at) AS at FROM (
       SELECT next_attempt_at AS at FROM attachment_files
        WHERE upload_state = 'pending' AND last_error IS NOT 'rejected' AND local_name IS NOT NULL
       UNION ALL
       SELECT next_attempt_at FROM storage_deletions)`,
  );
  return row?.at ?? null;
}

/** Local names of every attachment file still referenced, to tidy the folder. */
export async function referencedLocalNames(db: SqlDb): Promise<Set<string>> {
  const rows = await db.all<{ local_name: string }>(
    'SELECT local_name FROM attachment_files WHERE local_name IS NOT NULL',
  );
  return new Set(rows.map((r) => r.local_name));
}

/** attachment id → local file name, for every file stored on this device. */
export async function localNamesById(db: SqlDb): Promise<Map<string, string>> {
  const rows = await db.all<{ attachment_id: string; local_name: string }>(
    'SELECT attachment_id, local_name FROM attachment_files WHERE local_name IS NOT NULL',
  );
  return new Map(rows.map((r) => [r.attachment_id, r.local_name]));
}
