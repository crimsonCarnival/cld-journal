import { create } from 'zustand';

export type SyncStatus = 'idle' | 'syncing' | 'offline' | 'error';

type SyncStatusState = {
  status: SyncStatus;
  lastSyncedAt: string | null;
  /** Local changes the server does not have yet. */
  unsynced: number;
  /** Saved conflict copies waiting for the user (app/sync-issues.tsx). */
  conflicts: number;
  /** Queued changes the server refused, parked until retried or discarded. */
  refused: number;
};

export const useSyncStatus = create<SyncStatusState>()(() => ({
  status: 'idle',
  lastSyncedAt: null,
  unsynced: 0,
  conflicts: 0,
  refused: 0,
}));
