import {
  attachmentMimeType,
  attachmentProblem,
  canStripMetadata,
  stripImageMetadata,
  type AttachmentMimeType,
} from '@journal/core';

// Attachment bytes in this browser: one OPFS folder per account
// (attachments/<userId>/<localName>), next to the database's own pool
// folder. OPFS is private to this site and the browser does not show it to
// other sites. Sign-out deletes the folder with the database (signOutAndWipe).

const ROOT = 'attachments';

type Dir = FileSystemDirectoryHandle;

async function accountFolder(userId: string, create: boolean): Promise<Dir | null> {
  try {
    const root = await navigator.storage.getDirectory();
    const all = await root.getDirectoryHandle(ROOT, { create });
    return await all.getDirectoryHandle(userId, { create });
  } catch {
    return null; // missing (create: false) or OPFS unavailable
  }
}

async function writeFile(dir: Dir, name: string, bytes: Blob | Uint8Array): Promise<number> {
  const handle = await dir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  try {
    await writable.write(bytes instanceof Uint8Array ? new Blob([bytes as BlobPart]) : bytes);
  } finally {
    await writable.close();
  }
  return (await handle.getFile()).size;
}

/** The local copy, or null when this browser does not have it. */
export async function readLocalFile(userId: string, localName: string): Promise<File | null> {
  const dir = await accountFolder(userId, false);
  if (!dir) return null;
  try {
    return await (await dir.getFileHandle(localName)).getFile();
  } catch {
    return null;
  }
}

export type ImportedFile = {
  originalFilename: string;
  mimeType: AttachmentMimeType;
  sizeBytes: number;
  localName: string;
};

export type ImportProblem =
  'tooLarge' | 'empty' | 'unsupportedType' | 'unreadableImage' | 'heicNotYet';

export type ImportResult = { ok: true; file: ImportedFile } | { ok: false; problem: ImportProblem };

/** `.jpg` for "IMG_1.JPG", '' when the name has no short extension. */
export function extensionOf(filename: string): string {
  const match = /\.([A-Za-z0-9]{1,10})$/.exec(filename);
  return match && match.index > 0 ? `.${match[1]!.toLowerCase()}` : '';
}

/**
 * Copies a picked file into the account's folder, removing photo metadata on
 * the way. Checks the limits the server enforces first, so a file that would
 * be refused never enters the upload queue. HEIC is refused: browsers cannot
 * convert it, and its location data could not be removed.
 */
export async function importFile(userId: string, id: string, picked: File): Promise<ImportResult> {
  const mimeType = attachmentMimeType(picked.name, picked.type);
  const problem = attachmentProblem(picked.size, mimeType);
  if (problem || !mimeType) return { ok: false, problem: problem ?? 'unsupportedType' };
  if (mimeType === 'image/heic' || mimeType === 'image/heif') {
    return { ok: false, problem: 'heicNotYet' };
  }

  let bytes: Blob | Uint8Array = picked;
  if (canStripMetadata(mimeType)) {
    const cleaned = stripImageMetadata(new Uint8Array(await picked.arrayBuffer()), mimeType);
    // Could not be cleaned: refuse it rather than keep its location data.
    if (!cleaned) return { ok: false, problem: 'unreadableImage' };
    bytes = cleaned;
  }
  const dir = await accountFolder(userId, true);
  if (!dir) throw new Error('opfs-unavailable');
  const localName = id + extensionOf(picked.name);
  const sizeBytes = await writeFile(dir, localName, bytes);
  return { ok: true, file: { originalFilename: picked.name, mimeType, sizeBytes, localName } };
}

/** Saves bytes downloaded from storage and returns the local name. */
export async function saveDownloaded(
  userId: string,
  attachment: { id: string; originalFilename: string },
  blob: Blob,
): Promise<string> {
  const dir = await accountFolder(userId, true);
  if (!dir) throw new Error('opfs-unavailable');
  const localName = attachment.id + extensionOf(attachment.originalFilename);
  await writeFile(dir, localName, blob);
  return localName;
}

/** Deletes local copies; a file that is already gone is fine. */
export async function deleteLocalFiles(userId: string, localNames: string[]): Promise<void> {
  const dir = await accountFolder(userId, false);
  if (!dir) return;
  for (const name of localNames) await dir.removeEntry(name).catch(() => undefined);
}

/** Removes files no attachment row refers to (left by a crash or a removal). */
export async function sweepLocalFiles(userId: string, referenced: Set<string>): Promise<void> {
  const dir = await accountFolder(userId, false);
  if (!dir) return;
  const stray: string[] = [];
  for await (const name of (dir as Dir & { keys(): AsyncIterable<string> }).keys()) {
    if (!referenced.has(name)) stray.push(name);
  }
  await deleteLocalFiles(userId, stray);
}

/** Deletes every local file of the account (explicit sign-out). */
export async function deleteAccountFiles(userId: string): Promise<void> {
  try {
    const root = await navigator.storage.getDirectory();
    const all = await root.getDirectoryHandle(ROOT);
    await all.removeEntry(userId, { recursive: true });
  } catch (error) {
    // Nothing stored for this account is fine; anything else must stop the sign-out.
    if ((error as DOMException | null)?.name !== 'NotFoundError') throw error;
  }
}
