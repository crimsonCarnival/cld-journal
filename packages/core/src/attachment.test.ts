import { describe, expect, it } from 'vitest';

import {
  ATTACHMENT_MAX_BYTES,
  attachmentMimeType,
  attachmentProblem,
  attachmentStoragePath,
  cleanAttachmentName,
  storageFilename,
} from './attachment';

describe('attachmentMimeType', () => {
  it('trusts an allowed reported type', () => {
    expect(attachmentMimeType('scan', 'application/pdf')).toBe('application/pdf');
    expect(attachmentMimeType('x', 'IMAGE/JPEG; charset=binary')).toBe('image/jpeg');
  });

  it('falls back to the extension for generic or missing types', () => {
    expect(attachmentMimeType('Photo.HEIC', 'application/octet-stream')).toBe('image/heic');
    expect(attachmentMimeType('notes.md', null)).toBe('text/markdown');
  });

  it('rejects types the bucket does not allow', () => {
    expect(attachmentMimeType('clip.mp4', 'video/mp4')).toBeNull();
    expect(attachmentMimeType('run.exe')).toBeNull();
    expect(attachmentMimeType('README')).toBeNull();
  });
});

describe('attachmentProblem', () => {
  it('accepts the exact limit and rejects one byte more', () => {
    expect(attachmentProblem(ATTACHMENT_MAX_BYTES, 'image/png')).toBeNull();
    expect(attachmentProblem(ATTACHMENT_MAX_BYTES + 1, 'image/png')).toBe('tooLarge');
  });

  it('reports empty files and unknown types', () => {
    expect(attachmentProblem(0, 'text/plain')).toBe('empty');
    expect(attachmentProblem(10, null)).toBe('unsupportedType');
  });
});

describe('storageFilename', () => {
  it('keeps safe names', () => {
    expect(storageFilename('scan_01.pdf')).toBe('scan_01.pdf');
  });

  it('strips accents, spaces and path characters', () => {
    expect(storageFilename('Viaje a México.jpg')).toBe('Viaje_a_Mexico.jpg');
    expect(storageFilename('../../etc/passwd')).toBe('etc_passwd');
    expect(storageFilename('日記.txt')).toBe('file.txt');
  });

  it('caps the length and keeps the extension', () => {
    const name = storageFilename(`${'a'.repeat(300)}.jpeg`);
    expect(name.length).toBeLessThanOrEqual(100);
    expect(name.endsWith('.jpeg')).toBe(true);
  });

  it('only allows the characters the path rule allows', () => {
    for (const input of ['a b?c.png', 'ñandú.gif', ' .hidden', 'x\u0000y.txt']) {
      expect(storageFilename(input)).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]*$/);
    }
  });
});

describe('attachmentStoragePath', () => {
  it('starts with the owner, so storage RLS can check it', () => {
    expect(attachmentStoragePath('u1', 'a1', 'My photo.jpg')).toBe('u1/a1/My_photo.jpg');
  });
});

describe('cleanAttachmentName', () => {
  it('keeps what the user sees but drops slashes', () => {
    expect(cleanAttachmentName('  Viaje a México.jpg ')).toBe('Viaje a México.jpg');
    expect(cleanAttachmentName('a/b\\c.txt')).toBe('a_b_c.txt');
    expect(cleanAttachmentName('   ')).toBe('file');
    expect(cleanAttachmentName('x'.repeat(300))).toHaveLength(255);
  });
});
