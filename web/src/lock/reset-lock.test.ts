import type { SupabaseClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it } from 'vitest';

import { isLockOn, setPasscode, type LockStorage } from './lock-store';
import { resetLock } from './reset-lock';

const user = { id: 'u1', email: 'a@example.test' };

function memoryStorage(): LockStorage {
  const items = new Map<string, string>();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

const supabase = (error: { code?: string; name?: string; status?: number } | null) =>
  ({ auth: { signInWithPassword: async () => ({ error }) } }) as unknown as SupabaseClient;

let storage: LockStorage;
beforeEach(async () => {
  storage = memoryStorage();
  await setPasscode(storage, user.id, '2468');
});

describe('resetLock', () => {
  it('turns the lock off once the account password is right', async () => {
    expect(await resetLock(supabase(null), storage, user, 'pw')).toBe('ok');
    expect(isLockOn(storage, user.id)).toBe(false);
  });

  it('keeps the lock on a wrong password', async () => {
    const outcome = await resetLock(
      supabase({ code: 'invalid_credentials', status: 400 }),
      storage,
      user,
      'nope',
    );
    expect(outcome).toBe('wrongPassword');
    expect(isLockOn(storage, user.id)).toBe(true);
  });

  it('keeps the lock on when the server cannot be reached', async () => {
    const outcome = await resetLock(
      supabase({ name: 'AuthRetryableFetchError', status: 0 }),
      storage,
      user,
      'pw',
    );
    expect(outcome).toBe('offline');
    expect(isLockOn(storage, user.id)).toBe(true);
  });
});
