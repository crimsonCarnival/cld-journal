import {
  attachmentMimeType,
  attachmentProblem,
  canStripMetadata,
  stripImageMetadata,
  type AttachmentMimeType,
} from '@journal/core';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import { supabase } from './supabase';

// Attachment bytes on this device: one folder per account inside the app's
// own documents folder, which other apps cannot read and the OS does not
// clear. Sign-out deletes the folder with the database.

const BUCKET = 'attachments';

const folder = (userId: string) => new Directory(Paths.document, 'attachments', userId);

export const localFile = (userId: string, localName: string) => new File(folder(userId), localName);

export type ImportedFile = {
  originalFilename: string;
  mimeType: AttachmentMimeType;
  sizeBytes: number;
  localName: string;
};

export type ImportResult =
  | { ok: true; file: ImportedFile }
  | {
      ok: false;
      problem: 'tooLarge' | 'empty' | 'unsupportedType' | 'unreadableImage' | 'heicNotYet';
    };

/**
 * Copies a picked file into the account's folder, removing photo metadata on
 * the way. Checks the same limits the server enforces, so a file that would
 * be refused never enters the upload queue.
 */
export async function importFile(
  userId: string,
  id: string,
  picked: File,
  filename = picked.name,
): Promise<ImportResult> {
  const mimeType = attachmentMimeType(filename, picked.type);
  const problem = attachmentProblem(picked.size, mimeType);
  if (problem || !mimeType) return { ok: false, problem: problem ?? 'unsupportedType' };
  if (mimeType === 'image/heic' || mimeType === 'image/heif') {
    const context = ImageManipulator.manipulate(picked.uri);
    try {
      const rendered = await context.renderAsync();
      try {
        const jpeg = new File((await rendered.saveAsync({ format: SaveFormat.JPEG })).uri);
        try {
          return await importFile(userId, id, jpeg, filename.replace(/\.[^.]+$/, '') + '.jpg');
        } finally {
          jpeg.delete();
        }
      } finally {
        rendered.release();
      }
    } finally {
      context.release();
    }
  }

  const dir = folder(userId);
  dir.create({ intermediates: true, idempotent: true });
  const extension = picked.extension; // includes the dot, or ''
  const target = new File(dir, id + extension.toLowerCase());
  if (canStripMetadata(mimeType)) {
    const cleaned = stripImageMetadata(await picked.bytes(), mimeType);
    // Could not be cleaned: refuse it rather than keep its location data.
    if (!cleaned) return { ok: false, problem: 'unreadableImage' };
    target.create({ overwrite: true });
    await target.write(cleaned);
  } else {
    await picked.copy(target);
  }
  return {
    ok: true,
    file: {
      originalFilename: filename,
      mimeType,
      sizeBytes: target.size,
      localName: target.name,
    },
  };
}

/** Deletes local copies; a file that is already gone is fine. */
export function deleteLocalFiles(userId: string, localNames: string[]): void {
  for (const name of localNames) {
    const file = localFile(userId, name);
    if (file.exists) file.delete();
  }
}

/** Removes files no attachment row refers to (left by a crash or a removal). */
export function sweepLocalFiles(userId: string, referenced: Set<string>): void {
  const dir = folder(userId);
  if (!dir.exists) return;
  for (const item of dir.list()) {
    if (item instanceof File && !referenced.has(item.name)) item.delete();
  }
}

export function deleteAccountFiles(userId: string): void {
  const dir = folder(userId);
  if (dir.exists) dir.delete();
  const displays = displayFolder(userId);
  if (displays.exists) displays.delete();
}

// Display copies for photos inside the text (ADR 0002): at most 1280 px, JPEG.
// A cache: kept apart from the originals (the sweep above would delete them),
// rebuilt from the original whenever the OS clears it.
const DISPLAY_MAX = 1280;
const displayFolder = (userId: string) => new Directory(Paths.cache, 'display', userId);

/**
 * A data: URI of the photo's display copy, or null when the original is not on
 * this device. The WebView gets this, never a file path (no file access).
 */
export async function displayUri(
  userId: string,
  attachmentId: string,
  localName: string | null,
): Promise<string | null> {
  const cached = new File(displayFolder(userId), `${attachmentId}.jpg`);
  if (!cached.exists) {
    if (!localName || !localFile(userId, localName).exists) return null;
    const source = localFile(userId, localName).uri;
    const original = await ImageManipulator.manipulate(source).renderAsync();
    const { width, height } = original;
    const rendered =
      Math.max(width, height) > DISPLAY_MAX
        ? await ImageManipulator.manipulate(source)
            .resize(width >= height ? { width: DISPLAY_MAX } : { height: DISPLAY_MAX })
            .renderAsync()
        : original;
    const saved = new File(
      (await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })).uri,
    );
    const dir = displayFolder(userId);
    if (!dir.exists) dir.create({ intermediates: true });
    saved.move(cached);
  }
  return `data:image/jpeg;base64,${await cached.base64()}`;
}

/**
 * Removes display copies whose attachment no longer has a local original:
 * deleted on another device and synced here, emptied from the trash, or left
 * by a crash. Copies are derived from journal photos, so they must not outlive
 * them until the OS happens to clear the cache.
 */
export function sweepDisplayCopies(userId: string, keepIds: Set<string>): void {
  const dir = displayFolder(userId);
  if (!dir.exists) return;
  for (const item of dir.list()) {
    if (item instanceof File && !keepIds.has(item.name.replace(/\.jpg$/, ''))) item.delete();
  }
}

/** Drops a removed photo's display copy. */
export function deleteDisplayCopy(userId: string, attachmentId: string): void {
  const cached = new File(displayFolder(userId), `${attachmentId}.jpg`);
  if (cached.exists) cached.delete();
}

/** Downloads a stored file into the account's folder and returns its local name. */
export async function downloadFile(
  userId: string,
  attachment: { id: string; storagePath: string; originalFilename: string },
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(attachment.storagePath, 60);
  if (error) throw error;
  const dir = folder(userId);
  dir.create({ intermediates: true, idempotent: true });
  const dot = attachment.originalFilename.lastIndexOf('.');
  const extension = dot > 0 ? attachment.originalFilename.slice(dot).toLowerCase() : '';
  const target = new File(dir, attachment.id + extension);
  await File.downloadFileAsync(data.signedUrl, target, { idempotent: true });
  return target.name;
}
