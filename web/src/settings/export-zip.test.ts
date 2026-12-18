import { BlobReader, TextWriter, Uint8ArrayWriter, ZipReader } from '@zip.js/zip.js';
import { describe, expect, it } from 'vitest';

import { buildExportZip, type ExportZipInput } from './export-zip';

const PASSWORD = 'correct horse battery';
const bytes = (...values: number[]) => new Uint8Array(values);

const input = (overrides: Partial<ExportZipInput> = {}): ExportZipInput => ({
  folder: 'journal-export-2026-12-17',
  json: '{"entries":[]}',
  markdown: '# Journal',
  files: [],
  read: async () => null,
  password: PASSWORD,
  ...overrides,
});

async function entries(zip: Blob) {
  const reader = new ZipReader(new BlobReader(zip));
  const all = await reader.getEntries();
  await reader.close();
  return all;
}

async function readText(zip: Blob, path: string, password?: string) {
  const entry = (await entries(zip)).find((e) => e.filename === path);
  if (!entry || entry.directory) throw new Error(`missing ${path}`);
  return entry.getData(new TextWriter(), { password });
}

describe('buildExportZip', () => {
  it('puts the JSON and Markdown in one folder, readable with the password', async () => {
    const { zip, skipped } = await buildExportZip(input());
    expect((await entries(zip)).map((e) => e.filename).sort()).toEqual([
      'journal-export-2026-12-17/journal.json',
      'journal-export-2026-12-17/journal.md',
    ]);
    expect(await readText(zip, 'journal-export-2026-12-17/journal.json', PASSWORD)).toBe(
      '{"entries":[]}',
    );
    expect(await readText(zip, 'journal-export-2026-12-17/journal.md', PASSWORD)).toBe('# Journal');
    expect(skipped).toBe(0);
  });

  it('encrypts every entry with AES-256, so nothing opens without the password', async () => {
    const { zip } = await buildExportZip(input());
    for (const entry of await entries(zip)) {
      expect(entry.encrypted).toBe(true);
      expect(entry.zipCrypto).toBeFalsy();
    }
    await expect(readText(zip, 'journal-export-2026-12-17/journal.json')).rejects.toThrow();
    await expect(
      readText(zip, 'journal-export-2026-12-17/journal.json', 'wrong password'),
    ).rejects.toThrow();
  });

  it('refuses an empty password rather than writing an open zip', async () => {
    await expect(buildExportZip(input({ password: '' }))).rejects.toThrow();
  });

  it('adds local files named by attachment id, so the JSON can point to them', async () => {
    const stored = new Map([['f1.jpg', bytes(1, 2, 3)]]);
    const { zip } = await buildExportZip(
      input({
        folder: 'x',
        files: [{ id: 'f1', localName: 'f1.jpg' }],
        read: async (name) => stored.get(name) ?? null,
      }),
    );
    const entry = (await entries(zip)).find((e) => e.filename === 'x/files/f1.jpg');
    if (!entry || entry.directory) throw new Error('missing file');
    expect(await entry.getData(new Uint8ArrayWriter(), { password: PASSWORD })).toEqual(
      bytes(1, 2, 3),
    );
  });

  it('counts files this browser does not have, or cannot read, as skipped', async () => {
    const { zip, skipped } = await buildExportZip(
      input({
        folder: 'x',
        files: [
          { id: 'never-downloaded', localName: null },
          { id: 'gone', localName: 'gone.png' },
          { id: 'broken', localName: 'broken.pdf' },
        ],
        read: async (name) => {
          if (name === 'broken.pdf') throw new Error('NotReadableError');
          return null;
        },
      }),
    );
    expect(skipped).toBe(3);
    expect((await entries(zip)).some((e) => e.filename.includes('/files/'))).toBe(false);
  });
});
