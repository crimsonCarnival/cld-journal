import { deleteUserDb } from '@/storage/expo-db';
import { deleteAccountOnServer, type DeleteOutcome, type SqlDb } from '@journal/data';

import { forgetAppLock } from './app-lock';
import { deleteAccountFiles } from './attachment-files';
import { supabase } from './supabase';

export type { DeleteOutcome };

/**
 * Deletes the account for good (deleteAccountOnServer), then wipes this
 * device. Until the server call succeeds nothing local is touched, so a
 * failure leaves a working account.
 */
export async function deleteAccount(
  db: SqlDb,
  user: { id: string; email: string },
  password: string,
): Promise<DeleteOutcome> {
  const outcome = await deleteAccountOnServer(supabase, user, password);
  if (outcome !== 'deleted') return outcome;

  // The account no longer exists: from here on, failures only leave local
  // leftovers, which are removed as far as possible.
  await db.close().catch(() => undefined);
  await deleteUserDb(user.id).catch(() => undefined);
  try {
    deleteAccountFiles(user.id);
  } catch {
    // ignore
  }
  await forgetAppLock(user.id);
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
  return 'deleted';
}
