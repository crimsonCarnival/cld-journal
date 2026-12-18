// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { cspNonce } from './nonce';

afterEach(() => document.head.replaceChildren());

describe('cspNonce', () => {
  it("reads the page's nonce from the server-rendered style tag", () => {
    const style = document.createElement('style');
    style.setAttribute('nonce', 'abc123');
    document.head.append(style);
    expect(cspNonce()).toBe('abc123');
  });

  it('is undefined when the page has none', () => {
    expect(cspNonce()).toBeUndefined();
  });
});
