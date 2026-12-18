import { authErrorKey } from '@journal/data';
import type { SupabaseClient } from '@supabase/supabase-js';

import { forgetLock, type LockStorage } from './lock-store';

export type ResetOutcome = 'ok' | 'wrongPassword' | 'offline' | 'failed';

/**
 * A forgotten passcode: the account password, checked by the server, turns
 * the lock off. It proves no more than the passcode does about who is at
 * the computer, but it is what the owner can always recover by email.
 */
export async function resetLock(
  supabase: SupabaseClient,
  storage: LockStorage,
  user: { id: string; email: string },
  password: string,
): Promise<ResetOutcome> {
  const { error } = await supabase.auth.signInWithPassword({ email: user.email, password });
  if (error) {
    const key = authErrorKey(error);
    if (key === 'auth.errors.invalidCredentials') return 'wrongPassword';
    return key === 'errors.network' ? 'offline' : 'failed';
  }
  forgetLock(storage, user.id);
  return 'ok';
}
