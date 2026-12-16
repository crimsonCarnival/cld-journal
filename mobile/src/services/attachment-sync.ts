import {
  ackDeletions,
  dueDeletions,
  dueUploads,
  failDeletions,
  failUpload,
  markUploaded,
} from '@/storage/attachments';
import type { SqlDb } from '@/storage/sql';

// Moves attachment bytes to and from storage. Kept apart from the outbox: a
// large file failing on a weak connection must never hold back text sync.

export type StorageError = { status?: number } | null;

/** What the sync needs from file storage. supabase-file-api.ts implements it. */
export type FileApi = {
  /** Uploads the local copy. Must overwrite, so a repeat after a crash is harmless. */
  upload: (storagePath: string, localName: string, mimeType: string) => Promise<StorageError>;
  remove: (storagePaths: string[]) => Promise<StorageError>;
};

/**
 * Network trouble, expired sessions, throttling and server errors are worth
 * retrying; any other refusal (too large, type not allowed, not permitted)
 * will fail the same way every time.
 */
export function classifyStorageError(error: NonNullable<StorageError>): 'retry' | 'rejected' {
  const { status } = error;
  if (status === undefined || status === 0) return 'retry';
  if (status === 401 || status === 408 || status === 429 || status >= 500) return 'retry';
  return 'rejected';
}

/** Uploads every due file. One failing file never stops the others. */
export async function uploadPending(
  db: SqlDb,
  api: FileApi,
  now: () => number = Date.now,
): Promise<number> {
  let uploaded = 0;
  for (const file of await dueUploads(db, now())) {
    let error: StorageError;
    try {
      error = await api.upload(file.storagePath, file.localName, file.mimeType);
    } catch {
      error = {}; // thrown = no response: treat as a network failure
    }
    if (error) {
      await failUpload(db, file, classifyStorageError(error), now());
      continue;
    }
    await markUploaded(db, file.id);
    uploaded++;
  }
  return uploaded;
}

/** Deletes stored objects whose rows are gone. Deleting a missing object succeeds. */
export async function deleteRemoved(
  db: SqlDb,
  api: FileApi,
  now: () => number = Date.now,
): Promise<void> {
  const due = await dueDeletions(db, now());
  if (due.length === 0) return;
  let error: StorageError;
  try {
    error = await api.remove(due.map((d) => d.storagePath));
  } catch {
    error = {};
  }
  if (error) await failDeletions(db, due, now());
  else
    await ackDeletions(
      db,
      due.map((d) => d.storagePath),
    );
}
