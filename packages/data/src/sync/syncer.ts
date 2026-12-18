import { conflictCount, refusedCount } from '../storage/conflicts';
import { unsyncedCount } from '../storage/outbox';
import type { SqlDb } from '../storage/sql';

import type { FileApi } from './attachment-sync';
import { runSync, type SyncApi } from './sync-engine';
import { useSyncStatus } from './sync-status';

export type SyncerOptions = {
  db: SqlDb;
  api: SyncApi;
  files?: FileApi;
  /** After a successful sync, before status becomes 'idle'. */
  afterSync?: () => Promise<void>;
  /** Asked only after a failed sync. */
  isOffline: () => Promise<boolean>;
};

/**
 * Returns `syncNow`: runs push + pull and keeps `useSyncStatus` current.
 * Single-flight: a request during a sync runs one more sync afterwards.
 */
export function createSyncer({
  db,
  api,
  files,
  afterSync,
  isOffline,
}: SyncerOptions): () => Promise<void> {
  let running: Promise<void> | null = null;
  let again = false;

  const once = async () => {
    useSyncStatus.setState({ status: 'syncing' });
    try {
      await runSync(db, api, files);
      // Pulled rows may include preference changes from another device.
      await afterSync?.();
      useSyncStatus.setState({
        status: 'idle',
        lastSyncedAt: new Date().toISOString(),
      });
    } catch {
      // Never log the error: it can carry row data. The outbox keeps every change.
      const offline = await isOffline().catch(() => false);
      useSyncStatus.setState({ status: offline ? 'offline' : 'error' });
    } finally {
      useSyncStatus.setState({
        unsynced: await unsyncedCount(db),
        conflicts: await conflictCount(db),
        refused: await refusedCount(db),
      });
    }
  };

  return async (): Promise<void> => {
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
}
