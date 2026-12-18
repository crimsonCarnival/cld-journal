'use client';

import {
  createSyncer,
  deleteAccountOnServer,
  nextAttemptAt,
  readPreferences,
  referencedLocalNames,
  useSyncStatus,
  writePreferences,
  type DeleteOutcome,
  type SqlDb,
} from '@journal/data';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useTranslation } from 'react-i18next';

import { useAuth } from '@/auth/auth-provider';
import { OtherTabScreen } from '@/components/other-tab-screen';
import { forgetCachedPages } from '@/components/service-worker';
import { forgetLock } from '@/lock/lock-store';
import { StatusScreen } from '@/components/status-screen';
import { UnsupportedBrowser } from '@/components/unsupported-browser';
import { deleteAccountFiles, sweepLocalFiles } from '@/storage/attachment-files';
import { hasOpfs } from '@/storage/opfs-support';
import { acquireTabLock } from '@/storage/tab-lock';
import { deleteUserDb, openUserDb, releaseDbWorker, reopenUserDb } from '@/storage/user-db';
import { usePreferences } from '@/stores/preferences';
import { getSupabase } from '@/supabase/browser-client';

import { afterPendingSaves } from './pending-saves';
import { withRetry } from './retry-sync';
import { webSyncApi } from './supabase-apis';
import { supabaseFileApi } from './supabase-file-api';
import { bindSyncTriggers } from './sync-triggers';

export type Data = {
  userId: string;
  db: SqlDb;
  syncNow: () => Promise<void>;
  /** Call after a local write: syncs once writes pause for a moment. */
  syncSoon: () => void;
};

type Blocked = 'other-tab' | 'unsupported' | 'failed';

const DataContext = createContext<Data | null>(null);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Opens the database, retrying while another worker still holds the pool's
 * files: the tab this one took over from (it lets go once its last save is
 * written), or this tab's own worker from before a quick reload.
 */
async function openWithRetry(userId: string, attempts: number): Promise<SqlDb> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await openUserDb(userId);
    } catch (error) {
      if (attempt >= attempts) throw error;
      await wait(300);
    }
  }
}

/**
 * Opens the signed-in account's database in this browser and runs sync
 * while signed in: at start, when the tab becomes visible again, when the
 * network comes back, and shortly after local writes. Same rules as mobile.
 */
export function DataProvider({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [data, setData] = useState<Data | null>(null);
  const [blocked, setBlocked] = useState<{ userId: string; reason: Blocked } | null>(null);
  // Bumped by "Use this tab": reruns the effect, taking the lock over.
  const [takeover, setTakeover] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let db: SqlDb | null = null;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    const cleanups: (() => void)[] = [];
    const steal = takeover > 0;

    void (async () => {
      if (!hasOpfs()) {
        if (!cancelled) setBlocked({ userId, reason: 'unsupported' });
        return;
      }
      const lock = await acquireTabLock(navigator.locks, userId, steal);
      if (!lock) {
        if (!cancelled) setBlocked({ userId, reason: 'other-tab' });
        return;
      }
      cleanups.push(lock.release);
      if (cancelled) return lock.release();

      let opened: SqlDb;
      try {
        opened = await openWithRetry(userId, steal ? 20 : 5);
      } catch (error) {
        lock.release();
        if (!cancelled) {
          // OPFS exists (checked above), so a pool that will not install
          // after a takeover is still held by the other tab: offer it again.
          const code = (error as { code?: string }).code;
          const reason = steal
            ? 'other-tab'
            : code === 'opfs-unavailable'
              ? 'unsupported'
              : 'failed';
          setBlocked({ userId, reason });
        }
        return;
      }
      if (cancelled) {
        await opened.close();
        return lock.release();
      }
      db = opened;
      setBlocked(null);

      // Another tab pressed "Use this tab": stop writing and step aside.
      void lock.lost.then(async () => {
        if (cancelled) return;
        cancelled = true;
        cleanups.forEach((fn) => fn());
        // Unmount the screens now, so an open editor queues its last save
        // before the close below instead of after it.
        flushSync(() => {
          setData(null);
          setBlocked({ userId, reason: 'other-tab' });
        });
        await afterPendingSaves();
        await opened.close().catch(() => undefined);
        // The pool frees its files only when the worker ends.
        releaseDbWorker();
      });

      const retrying = withRetry(
        createSyncer({
          db: opened,
          api: webSyncApi(),
          files: supabaseFileApi(userId),
          afterSync: async () => {
            usePreferences.getState().hydrate(await readPreferences(opened, userId));
          },
          isOffline: () => Promise.resolve(!navigator.onLine),
        }),
        { nextAttemptAt: () => nextAttemptAt(opened), isOnline: () => navigator.onLine },
      );
      cleanups.push(retrying.stop);
      const syncNow = retrying.syncNow;
      const syncSoon = () => {
        clearTimeout(debounce);
        debounce = setTimeout(() => void syncNow(), 2_000);
      };

      // Before any screen can add a file: tidy copies left by a crash or a
      // removal. Never fatal; a stray file only costs space.
      try {
        await sweepLocalFiles(userId, await referencedLocalNames(opened));
      } catch {
        // Ignored on purpose; the next open tries again.
      }

      usePreferences.getState().hydrate(await readPreferences(opened, userId));
      usePreferences.getState().setPersist((patch) => {
        void writePreferences(opened, userId, patch).then(syncSoon);
      });

      cleanups.push(bindSyncTriggers({ doc: document, win: window }, () => void syncNow()));
      // Unsynced changes are safe in the database, but warn before leaving
      // so they are not stranded in a browser the user may not reopen soon.
      const onBeforeUnload = (event: BeforeUnloadEvent) => {
        if (useSyncStatus.getState().unsynced > 0) event.preventDefault();
      };
      window.addEventListener('beforeunload', onBeforeUnload);
      cleanups.push(() => window.removeEventListener('beforeunload', onBeforeUnload));
      // Ask the browser not to evict the journal under storage pressure.
      void navigator.storage?.persist?.().catch(() => undefined);

      setData({ userId, db: opened, syncNow, syncSoon });
      void syncNow();
    })();

    return () => {
      if (!cancelled) {
        cancelled = true;
        cleanups.forEach((fn) => fn());
      }
      clearTimeout(debounce);
      usePreferences.getState().setPersist(null);
      // Session ended (sign-out or expiry): close, but keep the file. Only an
      // explicit sign-out deletes it (signOutAndWipe), so an expired session
      // never destroys changes that have not synced yet.
      void db?.close().catch(() => undefined);
    };
  }, [userId, takeover]);

  const reason = blocked && blocked.userId === userId ? blocked.reason : null;
  if (reason === 'other-tab') return <OtherTabScreen onUseHere={() => setTakeover((n) => n + 1)} />;
  if (reason === 'unsupported') return <UnsupportedBrowser />;
  if (reason === 'failed') {
    return <StatusScreen title={t('common.appName')} body={t('web.openFailed')} />;
  }

  // Ignore data left from a previous account until the new one has opened.
  const current = data?.userId === userId ? data : null;
  return <DataContext.Provider value={current}>{children}</DataContext.Provider>;
}

/** The signed-in account's data, or null while it opens. */
export function useData(): Data | null {
  return useContext(DataContext);
}

/**
 * Explicit sign-out: deletes this account's local copy, then ends the
 * session. In that order because ending the session reloads every tab into
 * /sign-in, which would cut a delete still in flight short and leave the
 * journal on disk. If either step fails, the user stays signed in and the
 * database is reopened.
 */
export async function signOutAndWipe({ db, userId }: Data): Promise<void> {
  await db.close().catch(() => undefined);
  try {
    await deleteUserDb(userId);
    await deleteAccountFiles(userId);
    // Holds no account data, so a failure here never blocks the sign-out.
    await forgetCachedPages().catch(() => undefined);
    // scope 'local': sign out this browser only, not the user's other devices.
    const { error } = await getSupabase().auth.signOut({ scope: 'local' });
    if (error) throw error;
  } catch (error) {
    // Still signed in: give the page its database back, or every save and
    // sync after this would fail on a closed handle.
    await reopenUserDb(userId, db).catch(() => undefined);
    throw error;
  }
}

/**
 * Deletes the account for good (deleteAccountOnServer), then wipes this
 * browser. Nothing local is touched unless the server deleted the account,
 * so any other outcome leaves a working account. After that, local failures
 * only leave leftovers: the session still ends, since the account is gone.
 */
export async function deleteAccountAndWipe(
  { db, userId }: Data,
  email: string,
  password: string,
): Promise<DeleteOutcome> {
  const supabase = getSupabase();
  const outcome = await deleteAccountOnServer(supabase, { id: userId, email }, password);
  if (outcome !== 'deleted') return outcome;

  await db.close().catch(() => undefined);
  // Before ending the session, for the reason given in signOutAndWipe.
  await deleteUserDb(userId).catch(() => undefined);
  await deleteAccountFiles(userId).catch(() => undefined);
  await forgetCachedPages().catch(() => undefined);
  try {
    forgetLock(localStorage, userId);
  } catch {
    // Storage blocked: nothing was stored either.
  }
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
  return 'deleted';
}
