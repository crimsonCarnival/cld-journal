/// <reference types="node" />
import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { installWebCrypto, type WebCryptoImpl } from './webcrypto-install';

const impl: WebCryptoImpl = {
  getRandomValues: (array) => {
    array.fill(7);
    return array;
  },
  sha256: (data) => {
    const hash = createHash('sha256').update(data).digest();
    return Promise.resolve(hash.buffer.slice(hash.byteOffset, hash.byteOffset + hash.byteLength));
  },
};

describe('installWebCrypto', () => {
  it('provides what PKCE needs when crypto is missing', async () => {
    const target: { crypto?: unknown } = {};
    installWebCrypto(target, impl);
    const crypto = target.crypto as Crypto;
    expect([...crypto.getRandomValues(new Uint32Array(2))]).toEqual([7, 7]);
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('abc'));
    expect(Buffer.from(hash).toString('hex')).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    await expect(crypto.subtle.digest('SHA-1', new Uint8Array())).rejects.toThrow();
  });

  it('never replaces an existing implementation', () => {
    const own = () => 'native';
    const target = { crypto: { getRandomValues: own, subtle: { digest: own } } };
    installWebCrypto(target, impl);
    expect(target.crypto.getRandomValues).toBe(own);
    expect(target.crypto.subtle.digest).toBe(own);
  });
});
