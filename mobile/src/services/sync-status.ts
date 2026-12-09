import { create } from 'zustand';

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error';

type SyncStatusState = {
  status: SyncStatus;
  lastSyncedAt: string | null;
  /** Local changes the server does not have yet. */
  unsynced: number;
  /** Conflicts recorded in the last sync (resolution UI: milestone 6). */
  conflicts: number;
};

export const useSyncStatus = create<SyncStatusState>()(() => ({
  status: 'idle',
  lastSyncedAt: null,
  unsynced: 0,
  conflicts: 0,
}));
