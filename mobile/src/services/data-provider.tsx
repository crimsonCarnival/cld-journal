import * as Network from 'expo-network';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import {
  localNamesById,
  referencedLocalNames,
  readPreferences,
  writePreferences,
  type SqlDb,
  createSupabaseSyncApi,
  createSyncer,
  nextRetryAt,
  withRetry,
} from '@journal/data';
import { deleteUserDb, openUserDb } from '@/storage/expo-db';
import { usePreferences } from '@/stores/preferences';

import { deleteAccountFiles, sweepDisplayCopies, sweepLocalFiles } from './attachment-files';
import { useAuth } from './auth';
import { supabase } from './supabase';
import { supabaseFileApi } from './supabase-file-api';

type Data = {
  userId: string;
  db: SqlDb;
  syncNow: () => Promise<void>;
  /** Call after a local write: syncs once writes pause for a moment. */
  syncSoon: () => void;
};

const DataContext = createContext<Data | null>(null);

const syncApi = createSupabaseSyncApi(supabase);

const isOffline = async () => {
  const network = await Network.getNetworkStateAsync().catch(() => null);
  return network?.isInternetReachable === false;
};

/**
 * The account's syncer. After each sync it also schedules one more for when
 * a change or file that failed (and is waiting out its backoff) comes due;
 * otherwise it would wait for the next foreground, network change or edit.
 */
function syncerFor(db: SqlDb, userId: string) {
  const syncer = createSyncer({
    db,
    api: syncApi,
    files: supabaseFileApi(userId),
    afterSync: async () => {
      usePreferences.getState().hydrate(await readPreferences(db, userId));
    },
    isOffline,
  });
  return withRetry(syncer, {
    nextAttemptAt: () => nextRetryAt(db),
    isOnline: async () => !(await isOffline()),
  });
}

/**
 * Opens the signed-in account's local database and runs sync while signed
 * in: at start, when the app returns to the foreground, when the network
 * comes back, and shortly after local writes.
 */
export function DataProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const [data, setData] = useState<Data | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    let db: SqlDb | null = null;
    let debounce: ReturnType<typeof setTimeout> | undefined;
    let stopRetrying = () => undefined as void;
    const subscriptions: { remove: () => void }[] = [];

    void (async () => {
      const opened = await openUserDb(userId);
      if (cancelled) {
        await opened.close();
        return;
      }
      db = opened;
      // Before any screen can add a file: tidy copies left by a crash or a
      // permanent delete. Never fatal; a stray file only costs space.
      try {
        sweepLocalFiles(userId, await referencedLocalNames(opened));
        sweepDisplayCopies(userId, new Set((await localNamesById(opened)).keys()));
      } catch {
        // ignore
      }
      const retrying = syncerFor(opened, userId);
      stopRetrying = retrying.stop;
      const syncNow = retrying.syncNow;
      const syncSoon = () => {
        clearTimeout(debounce);
        debounce = setTimeout(() => void syncNow(), 2_000);
      };

      usePreferences.getState().hydrate(await readPreferences(opened, userId));
      usePreferences.getState().setPersist((patch) => {
        void writePreferences(opened, userId, patch).then(syncSoon);
      });

      subscriptions.push(
        AppState.addEventListener('change', (state) => {
          if (state === 'active') void syncNow();
        }),
        Network.addNetworkStateListener((state) => {
          if (state.isInternetReachable) void syncNow();
        }),
      );

      setData({ userId, db: opened, syncNow, syncSoon });
      void syncNow();
    })();

    return () => {
      cancelled = true;
      clearTimeout(debounce);
      stopRetrying();
      subscriptions.forEach((s) => s.remove());
      usePreferences.getState().setPersist(null);
      // Session ended (sign-out or expiry): close, but keep the file. Only an
      // explicit sign-out deletes it (signOutAndWipe), so an expired session
      // never destroys changes that have not synced yet.
      void db?.close().catch(() => undefined); // may already be closed by signOutAndWipe
    };
  }, [userId]);

  // Ignore data left from a previous account until the new one has opened.
  const current = data?.userId === userId ? data : null;
  return <DataContext.Provider value={current}>{children}</DataContext.Provider>;
}

/** The signed-in account's data, or null while it opens. */
export function useData(): Data | null {
  return useContext(DataContext);
}

/** Explicit sign-out: ends the session, then deletes this account's local cache. */
export async function signOutAndWipe({ db, userId }: Data): Promise<void> {
  // scope 'local': sign out this device only, not the user's other devices.
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
  // DataProvider's cleanup may close it concurrently; either way it is closed.
  await db.close().catch(() => undefined);
  await deleteUserDb(userId);
  deleteAccountFiles(userId);
}
