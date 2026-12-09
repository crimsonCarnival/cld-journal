import { describe, expect, it } from 'vitest';

import { cleanTagName, normalizeTagName, tagNameSchema } from './tags';

describe('cleanTagName', () => {
  it('trims and collapses whitespace but keeps case and accents', () => {
    expect(cleanTagName('  Viaje   a  México ')).toBe('Viaje a México');
  });

  it('composes to NFC', () => {
    const decomposed = 'México'; // e + combining acute
    expect(cleanTagName(decomposed)).toBe('México');
  });
});

describe('tagNameSchema', () => {
  it('rejects empty and over-long names after cleaning', () => {
    expect(tagNameSchema.safeParse('   ').success).toBe(false);
    expect(tagNameSchema.safeParse('x'.repeat(51)).success).toBe(false);
    expect(tagNameSchema.parse(' Work ')).toBe('Work');
  });
});

describe('normalizeTagName', () => {
  it('is case-insensitive', () => {
    expect(normalizeTagName('Work')).toBe(normalizeTagName('WORK'));
  });

  it('ignores whitespace differences', () => {
    expect(normalizeTagName('  road   trip ')).toBe(normalizeTagName('Road Trip'));
  });

  it('treats NFC and NFD spellings as the same tag', () => {
    expect(normalizeTagName('México')).toBe(normalizeTagName('México'));
  });

  it('keeps accents significant (matches private.normalize_tag_name in SQL)', () => {
    expect(normalizeTagName('año')).not.toBe(normalizeTagName('ano'));
    expect(normalizeTagName('MÉXICO')).toBe('méxico');
  });
});
