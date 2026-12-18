import type { TFunction } from 'i18next';

type Deps = {
  unsynced: () => Promise<number>;
  /** Shows the warning; resolves true if the user still wants to sign out. */
  confirm: (message: string) => Promise<boolean>;
  t: TFunction;
  signOut: () => Promise<void>;
};

/**
 * Signing out deletes this browser's copy of the journal, so changes that
 * have not synced would be lost: warn with their count first (mobile's
 * wording). Returns whether it signed out.
 */
export async function confirmSignOut({ unsynced, confirm, t, signOut }: Deps): Promise<boolean> {
  const pending = await unsynced();
  if (pending > 0 && !(await confirm(t('settings.signOutConfirm.body', { count: pending })))) {
    return false;
  }
  await signOut();
  return true;
}
