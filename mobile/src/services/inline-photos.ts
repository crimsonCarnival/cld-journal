import { imageAttachmentIds, type RichTextDoc } from '@journal/core';

import { displayUri } from '@/services/attachment-files';
import { getAttachment } from '@/storage/attachments';
import type { SqlDb } from '@/storage/sql';

const escapeXml = (text: string) => text.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Stands in for a photo whose file is not on this device (not downloaded yet,
 * or its attachment row has not synced). A data: URI, like real photos, so the
 * editor's "images from data: only" policy holds.
 */
export function photoPlaceholder(label: string, background: string, foreground: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360"><rect width="640" height="360" rx="16" fill="${escapeXml(background)}"/><text x="320" y="190" font-family="sans-serif" font-size="26" text-anchor="middle" fill="${escapeXml(foreground)}">${escapeXml(label)}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Display copies of the photos in an entry's text, by attachment id. Photos
 * whose file or row is missing are left out; the editor shows a placeholder.
 * They are never dropped here: a missing row may simply not have synced yet.
 */
export async function loadInlinePhotos(
  db: SqlDb,
  userId: string,
  doc: RichTextDoc,
): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const id of imageAttachmentIds(doc)) {
    const attachment = await getAttachment(db, id);
    if (!attachment) continue;
    const uri = await displayUri(userId, id, attachment.localName).catch(() => null);
    if (uri) out[id] = uri;
  }
  return out;
}
