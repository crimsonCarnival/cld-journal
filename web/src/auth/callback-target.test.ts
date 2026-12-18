import { describe, expect, it } from 'vitest';

import { callbackTarget } from './callback-target';

describe('callbackTarget', () => {
  it('sends a password-reset link to the reset screen', () => {
    expect(callbackTarget('/reset-password')).toBe('/reset-password');
  });

  it('sends everything else home', () => {
    expect(callbackTarget(null)).toBe('/');
    expect(callbackTarget('/journal')).toBe('/');
  });

  it('never redirects off-site', () => {
    expect(callbackTarget('https://evil.example')).toBe('/');
    expect(callbackTarget('//evil.example')).toBe('/');
    expect(callbackTarget('/reset-password/../../evil')).toBe('/');
  });
});
