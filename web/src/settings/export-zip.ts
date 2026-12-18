import { strToU8, zipSync, type Zippable } from 'fflate';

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
};

/**
 * The export as one zip, laid out like mobile's export folder: journal.json,
 * journal.md and files/<attachmentId><ext>. Files this browser does not have
 * are left out and counted, as on mobile. Built in memory: the browser can
 * only download a finished file.
 */
export async function buildExportZip(
  input: ExportZipInput,
): Promise<{ zip: Uint8Array; skipped: number }> {
  const { folder } = input;
  const entries: Zippable = {
    [`${folder}/journal.json`]: strToU8(input.json),
    [`${folder}/journal.md`]: strToU8(input.markdown),
  };
  let skipped = 0;
  for (const file of input.files) {
    const bytes = file.localName ? await input.read(file.localName).catch(() => null) : null;
    if (!bytes) {
      skipped++;
      continue;
    }
    // Photos and PDFs are compressed already: store them as they are.
    entries[`${folder}/files/${file.id}${extensionOf(file.localName!)}`] = [bytes, { level: 0 }];
  }
  return { zip: zipSync(entries), skipped };
}
