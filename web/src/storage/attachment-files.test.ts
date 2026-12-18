import { describe, expect, it } from 'vitest';

import { extensionOf, importFile } from './attachment-files';

const USER = '00000000-0000-4000-8000-0000000000a1';
const ID = '00000000-0000-4000-8000-0000000000f1';

describe('extensionOf', () => {
  it('lowercases a short extension', () => {
    expect(extensionOf('IMG_1.JPG')).toBe('.jpg');
    expect(extensionOf('notes.markdown')).toBe('.markdown');
  });

  it('ignores names without a real extension', () => {
    expect(extensionOf('README')).toBe('');
    expect(extensionOf('.hidden')).toBe('');
    expect(extensionOf('../etc/passwd')).toBe('');
  });
});

describe('importFile', () => {
  // Refusals happen before anything touches OPFS, so no storage is needed.
  it('refuses a type the bucket does not allow', async () => {
    const file = new File(['x'], 'run.exe', { type: 'application/x-msdownload' });
    expect(await importFile(USER, ID, file)).toEqual({ ok: false, problem: 'unsupportedType' });
  });

  it('refuses an empty file', async () => {
    const file = new File([], 'empty.txt', { type: 'text/plain' });
    expect(await importFile(USER, ID, file)).toEqual({ ok: false, problem: 'empty' });
  });

  it('refuses HEIC, whose location data a browser cannot remove', async () => {
    const file = new File(['x'], 'IMG_1.HEIC', { type: 'image/heic' });
    expect(await importFile(USER, ID, file)).toEqual({ ok: false, problem: 'heicNotYet' });
  });

  it('refuses a JPEG that cannot be cleaned of metadata', async () => {
    const file = new File([new Uint8Array([1, 2, 3])], 'broken.jpg', { type: 'image/jpeg' });
    expect(await importFile(USER, ID, file)).toEqual({ ok: false, problem: 'unreadableImage' });
  });
});
