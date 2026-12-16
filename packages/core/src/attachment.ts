/**
 * Attachment rules shared by every client.
 *
 * IMPORTANT: the `attachments` storage bucket enforces the same limit and MIME
 * allowlist (supabase/migrations/*_storage_attachments.sql). Keep them in sync:
 * checking here first gives a clear message instead of a failed upload.
 */

/** 25 MiB, the bucket's `file_size_limit`. */
export const ATTACHMENT_MAX_BYTES = 26_214_400;

export const ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/gif',
  'application/pdf',
  'text/plain',
  'text/markdown',
] as const;

export type AttachmentMimeType = (typeof ATTACHMENT_MIME_TYPES)[number];

/** Why a file cannot be attached, as an i18n-friendly key. */
export type AttachmentProblem = 'tooLarge' | 'empty' | 'unsupportedType';

const EXTENSION_TYPES: Record<string, AttachmentMimeType> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  gif: 'image/gif',
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
};

/**
 * The file's MIME type, or null if it is not allowed. Pickers sometimes report
 * a generic type (`application/octet-stream`) or none, so the extension is
 * the fallback.
 */
export function attachmentMimeType(
  filename: string,
  reported?: string | null,
): AttachmentMimeType | null {
  const type = reported?.toLowerCase().split(';')[0]?.trim();
  if (type && (ATTACHMENT_MIME_TYPES as readonly string[]).includes(type)) {
    return type as AttachmentMimeType;
  }
  const extension = filename.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  return extension ? (EXTENSION_TYPES[extension] ?? null) : null;
}

export function attachmentProblem(
  sizeBytes: number,
  mimeType: AttachmentMimeType | null,
): AttachmentProblem | null {
  if (!mimeType) return 'unsupportedType';
  if (sizeBytes <= 0) return 'empty';
  if (sizeBytes > ATTACHMENT_MAX_BYTES) return 'tooLarge';
  return null;
}

export const isImageType = (mimeType: string) => mimeType.startsWith('image/');

/**
 * The name used inside the storage path: ASCII letters, digits, `.`, `_` and
 * `-` only, at most 100 characters, extension kept. The original name is
 * stored separately (`original_filename`) for display.
 */
export function storageFilename(original: string): string {
  const clean = (part: string) =>
    part
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9_-]+/g, '_')
      .replace(/_+/g, '_')
      .replace(/^[_-]+|[_-]+$/g, '');
  const name = original.trim();
  // Only a short alphanumeric suffix counts as an extension ("../etc" is not one).
  const match = /\.([A-Za-z0-9]{1,10})$/.exec(name);
  const extension = match && match.index > 0 ? '.' + match[1] : '';
  const stem = clean(extension ? name.slice(0, -extension.length) : name);
  return (stem || 'file').slice(0, 100 - extension.length) + extension;
}

/** `<user_id>/<attachment_id>/<filename>`: storage RLS checks the first segment. */
export function attachmentStoragePath(
  userId: string,
  attachmentId: string,
  originalFilename: string,
): string {
  return `${userId}/${attachmentId}/${storageFilename(originalFilename)}`;
}

/** Display name: trimmed, at most 255 characters (the column's check). */
export function cleanAttachmentName(original: string): string {
  const name = original.normalize('NFC').trim().replace(/[\\/]/g, '_');
  return (name || 'file').slice(0, 255);
}
