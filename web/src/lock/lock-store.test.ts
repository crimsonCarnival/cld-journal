import { beforeEach, describe, expect, it } from 'vitest';

import {
  checkPasscode,
  credentialId,
  forgetLock,
  isLockOn,
  lockoutMs,
  setCredentialId,
  setPasscode,
  type LockStorage,
} from './lock-store';

const A = 'user-a';
const B = 'user-b';

function memoryStorage(): LockStorage & { dump: () => string } {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
    dump: () => JSON.stringify([...items]),
  };
}

let storage: ReturnType<typeof memoryStorage>;
beforeEach(() => {
  storage = memoryStorage();
});

describe('lock store', () => {
  it('is off until a passcode is set, and only for that account', async () => {
    expect(isLockOn(storage, A)).toBe(false);
    await setPasscode(storage, A, '2468');
    expect(isLockOn(storage, A)).toBe(true);
    expect(isLockOn(storage, B)).toBe(false);
  });

  it('accepts the passcode and refuses anything else', async () => {
    await setPasscode(storage, A, '2468');
    expect(await checkPasscode(storage, A, '2468', 0)).toEqual({ ok: true });
    expect((await checkPasscode(storage, A, '2469', 0)).ok).toBe(false);
  });

  it('never stores the passcode itself', async () => {
    await setPasscode(storage, A, 'tulip-garden');
    expect(storage.dump()).not.toContain('tulip-garden');
  });

  it('salts each passcode, so the same one never stores the same', async () => {
    await setPasscode(storage, A, '2468');
    await setPasscode(storage, B, '2468');
    const [first, second] = (JSON.parse(storage.dump()) as [string, string][]).map(
      ([, value]) => (JSON.parse(value) as { hash: string }).hash,
    );
    expect(first).not.toBe(second);
  });

  it('makes the user wait after repeated wrong passcodes, even for the right one', async () => {
    await setPasscode(storage, A, '2468');
    let now = 1_000;
    let result = await checkPasscode(storage, A, '0000', now);
    for (let failed = 1; lockoutMs(failed) === 0; failed++) {
      expect(result).toEqual({ ok: false, retryAt: null });
      result = await checkPasscode(storage, A, '0000', now);
    }
    expect(result.ok).toBe(false);
    const retryAt = (result as { retryAt: number | null }).retryAt;
    expect(retryAt).toBeGreaterThan(now);

    expect(await checkPasscode(storage, A, '2468', retryAt! - 1)).toEqual({ ok: false, retryAt });
    now = retryAt!;
    expect(await checkPasscode(storage, A, '2468', now)).toEqual({ ok: true });
  });

  it('starts counting again after the right passcode', async () => {
    await setPasscode(storage, A, '2468');
    await checkPasscode(storage, A, '0000', 0);
    await checkPasscode(storage, A, '2468', 0);
    expect(await checkPasscode(storage, A, '0000', 0)).toEqual({ ok: false, retryAt: null });
  });

  it('keeps the fingerprint credential when the passcode changes', async () => {
    await setPasscode(storage, A, '2468');
    setCredentialId(storage, A, 'cred-1');
    await setPasscode(storage, A, '1357');
    expect(credentialId(storage, A)).toBe('cred-1');
    setCredentialId(storage, A, null);
    expect(credentialId(storage, A)).toBeNull();
  });

  it('forgets everything for the account', async () => {
    await setPasscode(storage, A, '2468');
    setCredentialId(storage, A, 'cred-1');
    forgetLock(storage, A);
    expect(isLockOn(storage, A)).toBe(false);
    expect(credentialId(storage, A)).toBeNull();
  });
});

describe('lockoutMs', () => {
  it('allows a few typos, then waits longer each time, up to a limit', () => {
    expect(lockoutMs(1)).toBe(0);
    const first = [1, 2, 3, 4, 5, 6, 7, 8].find((n) => lockoutMs(n) > 0)!;
    expect(first).toBeGreaterThan(2);
    expect(lockoutMs(first + 1)).toBeGreaterThan(lockoutMs(first));
    expect(lockoutMs(1000)).toBeLessThanOrEqual(60 * 60_000);
  });
});
