import { BlobWriter, TextReader, Uint8ArrayReader, ZipWriter } from '@zip.js/zip.js';

import { extensionOf } from '@/storage/attachment-files';

export type ExportZipInput = {
  /** The one top-level folder everything goes in, e.g. journal-export-2026-12-17. */
  folder: string;
  json: string;
  markdown: string;
  /** Every exported attachment; localName is null when this browser never downloaded it. */
  files: { id: string; localName: string | null }[];
  /** The local copy's bytes, or null when it is gone. */
  read: (localName: string) => Promise<Uint8Array | null>;
  /** Encrypts every entry with AES-256. Required: an export is never written in the clear. */
  password: string;
};

/**
 * The export as one AES-256 encrypted zip, laid out like mobile's export
 * folder: journal.json, journal.md and files/<attachmentId><ext>. Files this
 * browser does not have are left out and counted, as on mobile. Entry names
 * are not encrypted (zip only encrypts contents); they reveal nothing but
 * attachment ids. Built in memory: the browser can only download a finished
 * file.
 */
export async function buildExportZip(
  input: ExportZipInput,
): Promise<{ zip: Blob; skipped: number }> {
  if (!input.password) throw new Error('export-password-required');
  const { folder } = input;
  const writer = new ZipWriter(new BlobWriter('application/zip'), {
    password: input.password,
    encryptionStrength: 3, // AES-256
    zipCrypto: false,
    // Workers would load from blob: URLs; the work is small enough here.
    useWebWorkers: false,
  });
  await writer.add(`${folder}/journal.json`, new TextReader(input.json));
  await writer.add(`${folder}/journal.md`, new TextReader(input.markdown));
  let skipped = 0;
  for (const file of input.files) {
    const bytes = file.localName ? await input.read(file.localName).catch(() => null) : null;
    if (!bytes) {
      skipped++;
      continue;
    }
    // Photos and PDFs are compressed already: store them as they are.
    await writer.add(
      `${folder}/files/${file.id}${extensionOf(file.localName!)}`,
      new Uint8ArrayReader(bytes),
      { level: 0 },
    );
  }
  return { zip: await writer.close(), skipped };
}
