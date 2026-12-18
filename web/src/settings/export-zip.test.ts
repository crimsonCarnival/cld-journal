import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';

import { buildExportZip } from './export-zip';

const bytes = (...values: number[]) => new Uint8Array(values);

describe('buildExportZip', () => {
  it('puts the JSON and Markdown in one folder', async () => {
    const { zip, skipped } = await buildExportZip({
      folder: 'journal-export-2026-12-17',
      json: '{"entries":[]}',
      markdown: '# Journal',
      files: [],
      read: async () => null,
    });
    const contents = unzipSync(zip);
    expect(Object.keys(contents).sort()).toEqual([
      'journal-export-2026-12-17/journal.json',
      'journal-export-2026-12-17/journal.md',
    ]);
    expect(strFromU8(contents['journal-export-2026-12-17/journal.json']!)).toBe('{"entries":[]}');
    expect(strFromU8(contents['journal-export-2026-12-17/journal.md']!)).toBe('# Journal');
    expect(skipped).toBe(0);
  });

  it('adds local files named by attachment id, so the JSON can point to them', async () => {
    const stored = new Map([['f1.jpg', bytes(1, 2, 3)]]);
    const { zip } = await buildExportZip({
      folder: 'x',
      json: '{}',
      markdown: '',
      files: [{ id: 'f1', localName: 'f1.jpg' }],
      read: async (name) => stored.get(name) ?? null,
    });
    expect(unzipSync(zip)['x/files/f1.jpg']).toEqual(bytes(1, 2, 3));
  });

  it('counts files this browser does not have, or cannot read, as skipped', async () => {
    const { zip, skipped } = await buildExportZip({
      folder: 'x',
      json: '{}',
      markdown: '',
      files: [
        { id: 'never-downloaded', localName: null },
        { id: 'gone', localName: 'gone.png' },
        { id: 'broken', localName: 'broken.pdf' },
      ],
      read: async (name) => {
        if (name === 'broken.pdf') throw new Error('NotReadableError');
        return null;
      },
    });
    expect(skipped).toBe(3);
    expect(Object.keys(unzipSync(zip)).some((path) => path.includes('/files/'))).toBe(false);
  });
});
