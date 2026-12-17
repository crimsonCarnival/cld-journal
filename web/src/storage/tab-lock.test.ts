import { describe, expect, it } from 'vitest';

import { acquireTabLock, type LockManagerLike } from './tab-lock';

/**
 * In-memory Web Locks with the two options tab-lock uses: `ifAvailable`
 * (call back with null when held) and `steal` (take it; the holder's
 * request promise rejects with AbortError).
 */
function fakeLocks(): LockManagerLike {
  const held = new Map<string, { abort: (e: Error) => void }>();
  return {
    request: ((
      name: string,
      options: LockOptions,
      callback: (lock: Lock | null) => Promise<unknown>,
    ) => {
      if (held.has(name) && !options.steal) {
        if (options.ifAvailable) return Promise.resolve(callback(null));
        return new Promise(() => undefined); // would wait; not used here
      }
      if (options.steal) {
        held.get(name)?.abort(new DOMException('stolen', 'AbortError'));
      }
      return new Promise((resolve, reject) => {
        const entry = { abort: reject };
        held.set(name, entry);
        void Promise.resolve(callback({ name, mode: 'exclusive' } as Lock)).then((value) => {
          if (held.get(name) === entry) held.delete(name);
          resolve(value as never);
        });
      });
    }) as LockManagerLike['request'],
  };
}

const USER = '00000000-0000-4000-8000-0000000000b1';

describe('acquireTabLock', () => {
  it('lets only the first tab hold the lock', async () => {
    const locks = fakeLocks();
    expect(await acquireTabLock(locks, USER, false)).not.toBeNull();
    expect(await acquireTabLock(locks, USER, false)).toBeNull();
  });

  it('takes over with steal and tells the old holder', async () => {
    const locks = fakeLocks();
    const first = await acquireTabLock(locks, USER, false);
    let lost = false;
    void first?.lost.then(() => (lost = true));

    expect(await acquireTabLock(locks, USER, true)).not.toBeNull();
    await Promise.resolve();
    await Promise.resolve();
    expect(lost).toBe(true);
  });

  it('frees the lock on release', async () => {
    const locks = fakeLocks();
    const first = await acquireTabLock(locks, USER, false);
    first?.release();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await acquireTabLock(locks, USER, false)).not.toBeNull();
  });

  it('keeps accounts apart', async () => {
    const locks = fakeLocks();
    await acquireTabLock(locks, USER, false);
    expect(await acquireTabLock(locks, USER.replace('b1', 'b2'), false)).not.toBeNull();
  });
});
