import { isSafeHref } from '@journal/core';
import { describe, expect, it } from 'vitest';

import { normalizeHref } from './link-dialog';

describe('normalizeHref', () => {
  it('adds https:// to a bare address', () => {
    expect(normalizeHref(' example.com/a ')).toBe('https://example.com/a');
    expect(normalizeHref('localhost:3000')).toBe('https://localhost:3000');
  });

  it('keeps an address that has a scheme', () => {
    expect(normalizeHref('mailto:me@example.com')).toBe('mailto:me@example.com');
    expect(normalizeHref('http://example.com')).toBe('http://example.com');
  });

  it('leaves unsafe schemes for isSafeHref to refuse', () => {
    const href = normalizeHref('javascript:alert(1)');
    expect(href).toBe('javascript:alert(1)');
    expect(isSafeHref(href)).toBe(false);
  });

  it('keeps an empty answer empty (removes the link)', () => {
    expect(normalizeHref('   ')).toBe('');
  });
});
