import { describe, expect, it } from 'vitest';

import { resolveLanguage, resolveScheme } from './resolve';

describe('resolveScheme', () => {
  it('follows the system only when the preference is system', () => {
    expect(resolveScheme('system', true)).toBe('dark');
    expect(resolveScheme('system', false)).toBe('light');
    expect(resolveScheme('light', true)).toBe('light');
    expect(resolveScheme('dark', false)).toBe('dark');
  });
});

describe('resolveLanguage', () => {
  it('uses the request language unless the user chose one', () => {
    expect(resolveLanguage('system', 'es')).toBe('es');
    expect(resolveLanguage('en', 'es')).toBe('en');
    expect(resolveLanguage('es', 'en')).toBe('es');
  });
});
