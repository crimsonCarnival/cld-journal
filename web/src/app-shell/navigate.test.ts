import { describe, expect, it } from 'vitest';

import { isPlainLeftClick } from './navigate';

const click = (over: Partial<Parameters<typeof isPlainLeftClick>[0]> = {}) => ({
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  defaultPrevented: false,
  ...over,
});

describe('isPlainLeftClick', () => {
  it('handles a plain left click in the app', () => {
    expect(isPlainLeftClick(click())).toBe(true);
  });

  it('leaves new-tab, new-window and download clicks to the browser', () => {
    expect(isPlainLeftClick(click({ metaKey: true }))).toBe(false);
    expect(isPlainLeftClick(click({ ctrlKey: true }))).toBe(false);
    expect(isPlainLeftClick(click({ shiftKey: true }))).toBe(false);
    expect(isPlainLeftClick(click({ altKey: true }))).toBe(false);
    expect(isPlainLeftClick(click({ button: 1 }))).toBe(false);
    expect(isPlainLeftClick(click({ defaultPrevented: true }))).toBe(false);
  });
});
