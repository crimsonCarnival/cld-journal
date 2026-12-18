import type { SupabaseClient } from '@supabase/supabase-js';

import { authErrorKey } from './auth-errors';

const BUCKET = 'attachments';
const PAGE = 1000;

export type DeleteOutcome = 'deleted' | 'wrongPassword' | 'offline' | 'failed';

/** Every object in the account's folder: `<userId>/<attachmentId>/<file>`. */
async function storedPaths(supabase: SupabaseClient, userId: string): Promise<string[]> {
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
 * The server half of deleting an account, shared by mobile and web: checks
 * the password, removes the stored files, then deletes the account (which
 * cascades to every row). Touches nothing on the device, so on any outcome
 * but 'deleted' the account still works; each app wipes its local copy only
 * after 'deleted'.
 */
export async function deleteAccountOnServer(
  supabase: SupabaseClient,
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
      const paths = await storedPaths(supabase, user.id);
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
  return 'deleted';
}
