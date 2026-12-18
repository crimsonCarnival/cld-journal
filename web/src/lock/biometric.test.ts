import { afterEach, describe, expect, it, vi } from 'vitest';

import { biometricAvailable, registerBiometric, verifyBiometric } from './biometric';

const RAW_ID = new Uint8Array([251, 255, 1, 2]);
const RAW_ID_B64URL = '-_8BAg';

/** authenticatorData: 32-byte rpIdHash, then the flags byte (0x04 = user verified). */
const authData = (flags: number) => {
  const data = new Uint8Array(37);
  data[32] = flags;
  return data.buffer;
};

function stubCredentials(overrides: { create?: unknown; get?: unknown }) {
  const create = vi.fn(async () => overrides.create);
  const get = vi.fn(async () => overrides.get);
  vi.stubGlobal('navigator', { credentials: { create, get } });
  return { create, get };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('biometricAvailable', () => {
  it('is false where the browser has no WebAuthn', async () => {
    vi.stubGlobal('PublicKeyCredential', undefined);
    expect(await biometricAvailable()).toBe(false);
  });

  it('asks the browser for a built-in authenticator that verifies the user', async () => {
    vi.stubGlobal('PublicKeyCredential', {
      isUserVerifyingPlatformAuthenticatorAvailable: async () => true,
    });
    expect(await biometricAvailable()).toBe(true);
  });
});

describe('registerBiometric', () => {
  it('creates a credential on this device that requires verification, and returns its id', async () => {
    const { create } = stubCredentials({ create: { rawId: RAW_ID.buffer } });
    expect(await registerBiometric('Journal', 'a@example.test')).toBe(RAW_ID_B64URL);
    const options = (create.mock.calls[0] as unknown as [CredentialCreationOptions])[0].publicKey!;
    expect(options.authenticatorSelection).toMatchObject({
      authenticatorAttachment: 'platform',
      userVerification: 'required',
    });
    expect(options.attestation).toBe('none');
  });

  it('returns null when the user cancels', async () => {
    vi.stubGlobal('navigator', {
      credentials: {
        create: async () => {
          throw new DOMException('cancelled', 'NotAllowedError');
        },
      },
    });
    expect(await registerBiometric('Journal', 'a@example.test')).toBeNull();
  });
});

describe('verifyBiometric', () => {
  it('passes when the stored credential answered and the user was verified', async () => {
    const { get } = stubCredentials({
      get: { rawId: RAW_ID.buffer, response: { authenticatorData: authData(0x05) } },
    });
    expect(await verifyBiometric(RAW_ID_B64URL)).toBe(true);
    const options = (get.mock.calls[0] as unknown as [CredentialRequestOptions])[0].publicKey!;
    expect(options.userVerification).toBe('required');
    expect(new Uint8Array(options.allowCredentials![0]!.id as ArrayBuffer)).toEqual(RAW_ID);
  });

  it('fails when the authenticator only saw a presence, not the user', async () => {
    stubCredentials({
      get: { rawId: RAW_ID.buffer, response: { authenticatorData: authData(0x01) } },
    });
    expect(await verifyBiometric(RAW_ID_B64URL)).toBe(false);
  });

  it('fails when another credential answered', async () => {
    stubCredentials({
      get: { rawId: new Uint8Array([9]).buffer, response: { authenticatorData: authData(0x05) } },
    });
    expect(await verifyBiometric(RAW_ID_B64URL)).toBe(false);
  });

  it('fails when the user cancels', async () => {
    vi.stubGlobal('navigator', {
      credentials: {
        get: async () => {
          throw new DOMException('cancelled', 'NotAllowedError');
        },
      },
    });
    expect(await verifyBiometric(RAW_ID_B64URL)).toBe(false);
  });
});
