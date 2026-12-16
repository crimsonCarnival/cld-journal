import { deleteUserDb } from '@/storage/expo-db';
import type { SqlDb } from '@/storage/sql';

import { forgetAppLock } from './app-lock';
import { deleteAccountFiles } from './attachment-files';
import { authErrorKey } from './auth';
import { supabase } from './supabase';

const BUCKET = 'attachments';
const PAGE = 1000;

export type DeleteOutcome = 'deleted' | 'wrongPassword' | 'offline' | 'failed';

/** Every object in the account's folder: `<userId>/<attachmentId>/<file>`. */
async function storedPaths(userId: string): Promise<string[]> {
  const paths: string[] = [];
  const { data: folders, error } = await supabase.storage
    .from(BUCKET)
    .list(userId, { limit: PAGE });
  if (error) throw error;
  for (const folder of folders) {
    const prefix = `${userId}/${folder.name}`;
    // A file directly in the user folder has an id; a "folder" entry does not.
    if (folder.id) {
      paths.push(prefix);
      continue;
    }
    const { data: files, error: listError } = await supabase.storage
      .from(BUCKET)
      .list(prefix, { limit: PAGE });
    if (listError) throw listError;
    paths.push(...files.map((file) => `${prefix}/${file.name}`));
  }
  return paths;
}

/**
 * Deletes the account for good: checks the password, removes the stored
 * files, deletes the account on the server (which cascades to every row),
 * then wipes this device. Until the server call succeeds nothing local is
 * touched, so a failure leaves a working account.
 */
export async function deleteAccount(
  db: SqlDb,
  user: { id: string; email: string },
  password: string,
): Promise<DeleteOutcome> {
  const { error: authError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password,
  });
  if (authError) {
    const key = authErrorKey(authError);
    if (key === 'auth.errors.invalidCredentials') return 'wrongPassword';
    return key === 'errors.network' ? 'offline' : 'failed';
  }

  try {
    // Pages of PAGE: repeat until the folder is empty (removals shrink it).
    // A removal that deletes nothing (e.g. refused by a policy without an
    // error) must not loop forever: give up, and the server function will
    // refuse to delete an account that still has files.
    for (let round = 0; ; round++) {
      const paths = await storedPaths(user.id);
      if (paths.length === 0) break;
      if (round >= 20) throw new Error('stored files could not be removed');
      for (let i = 0; i < paths.length; i += 100) {
        const { data, error } = await supabase.storage.from(BUCKET).remove(paths.slice(i, i + 100));
        if (error) throw error;
        if (data.length === 0) throw new Error('stored files could not be removed');
      }
    }
    const { error } = await supabase.rpc('delete_account');
    if (error) throw error;
  } catch {
    return 'failed';
  }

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
