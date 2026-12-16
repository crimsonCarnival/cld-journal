import * as Network from 'expo-network';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { localNamesById, referencedLocalNames } from '@/storage/attachments';
import { conflictCount, refusedCount } from '@/storage/conflicts';
import { deleteUserDb, openUserDb } from '@/storage/expo-db';
import { unsyncedCount } from '@/storage/outbox';
import { readPreferences, writePreferences } from '@/storage/preferences';
import type { SqlDb } from '@/storage/sql';
import { usePreferences } from '@/stores/preferences';

import { deleteAccountFiles, sweepDisplayCopies, sweepLocalFiles } from './attachment-files';
import { useAuth } from './auth';
import { supabase } from './supabase';
import { supabaseFileApi } from './supabase-file-api';
import { supabaseSyncApi } from './supabase-sync-api';
import { runSync } from './sync-engine';
import { useSyncStatus } from './sync-status';

type Data = {
  userId: string;
  db: SqlDb;
  syncNow: () => Promise<void>;
  /** Call after a local write: syncs once writes pause for a moment. */
  syncSoon: () => void;
};

const DataContext = createContext<Data | null>(null);

function createSyncer(db: SqlDb, userId: string) {
  const files = supabaseFileApi(userId);
  let running: Promise<void> | null = null;
  let again = false;

  const once = async () => {
    useSyncStatus.setState({ status: 'syncing' });
    try {
      await runSync(db, supabaseSyncApi, files);
      // Pulled rows may include preference changes from another device.
      usePreferences.getState().hydrate(await readPreferences(db, userId));
      useSyncStatus.setState({
        status: 'idle',
        lastSyncedAt: new Date().toISOString(),
      });
    } catch {
      // Never log the error: it can carry row data. The outbox keeps every change.
      const network = await Network.getNetworkStateAsync().catch(() => null);
      useSyncStatus.setState({
        status: network?.isInternetReachable === false ? 'offline' : 'error',
      });
    } finally {
      useSyncStatus.setState({
        unsynced: await unsyncedCount(db),
        conflicts: await conflictCount(db),
        refused: await refusedCount(db),
      });
    }
  };

  /** Single-flight: a request during a sync runs one more sync afterwards. */
  const syncNow = async (): Promise<void> => {
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        await once();
      } while (again);
    })().finally(() => {
      running = null;
    });
    return running;
  };
  return syncNow;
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
      const syncNow = createSyncer(opened, userId);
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
