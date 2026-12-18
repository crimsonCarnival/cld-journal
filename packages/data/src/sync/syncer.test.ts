import { beforeEach, describe, expect, it, vi } from 'vitest';

import { enqueue } from '../storage/outbox';
import { migrate, rowKey } from '../storage/schema';
import type { SqlDb } from '../storage/sql';
import { openTestDb } from '../storage/test-db';

import type { SyncApi } from './sync-engine';
import { createSyncer } from './syncer';
import { useSyncStatus } from './sync-status';

const ENTRY = '00000000-0000-4000-8000-0000000000e1';

/** A server with nothing to pull whose horizon() waits for `release()`. */
function gatedServer() {
  const gates: (() => void)[] = [];
  const horizon = vi.fn(
    () =>
      new Promise<string>((resolve) => {
        gates.push(() => resolve('1000'));
      }),
  );
  const api: SyncApi = {
    horizon,
    pullPage: () => Promise.resolve({ rows: [], has_more: false, next_txid: '0', next_seq: 0 }),
    insert: () => Promise.resolve({ error: null }),
    update: () => Promise.resolve({ matched: true, revision: 2, error: null }),
    remove: () => Promise.resolve({ matched: true, error: null }),
    fetchRow: () => Promise.resolve(null),
  };
  /** Lets the oldest waiting horizon() call finish. */
  const release = async () => {
    // Let the syncer reach horizon() before releasing it.
    await vi.waitFor(() => expect(gates.length).toBeGreaterThan(0));
    gates.shift()?.();
  };
  return { api, horizon, release };
}

/** Every request fails, as when the network is down. */
function failingServer(): SyncApi {
  const down = () => Promise.reject(new Error('offline'));
  return {
    horizon: down,
    pullPage: down,
    insert: down,
    update: down,
    remove: down,
    fetchRow: down,
  };
}

let db: SqlDb;

beforeEach(async () => {
  db = openTestDb();
  await migrate(db);
  useSyncStatus.setState({
    status: 'idle',
    lastSyncedAt: null,
    unsynced: 0,
    conflicts: 0,
    refused: 0,
  });
});

describe('createSyncer', () => {
  it('runs one extra sync when called during a sync', async () => {
    const server = gatedServer();
    const syncNow = createSyncer({ db, api: server.api, isOffline: () => Promise.resolve(false) });

    const first = syncNow();
    const second = syncNow();
    await server.release();
    await server.release();
    await Promise.all([first, second]);
    expect(server.horizon).toHaveBeenCalledTimes(2);

    const third = syncNow();
    await server.release();
    await third;
    expect(server.horizon).toHaveBeenCalledTimes(3);
  });

  it('sets offline when the sync fails and isOffline is true', async () => {
    await createSyncer({ db, api: failingServer(), isOffline: () => Promise.resolve(true) })();
    expect(useSyncStatus.getState().status).toBe('offline');
  });

  it('sets error when the sync fails and isOffline is false', async () => {
    await createSyncer({ db, api: failingServer(), isOffline: () => Promise.resolve(false) })();
    expect(useSyncStatus.getState().status).toBe('error');
  });

  it('sets idle and lastSyncedAt after success and calls afterSync once', async () => {
    const server = gatedServer();
    const afterSync = vi.fn(() => Promise.resolve());
    useSyncStatus.setState({ status: 'error' });
    const done = createSyncer({
      db,
      api: server.api,
      afterSync,
      isOffline: () => Promise.resolve(false),
    })();
    await server.release();
    await done;
    expect(afterSync).toHaveBeenCalledTimes(1);
    expect(useSyncStatus.getState().status).toBe('idle');
    expect(useSyncStatus.getState().lastSyncedAt).not.toBeNull();
  });

  it('updates unsynced count even when the sync fails', async () => {
    await enqueue(db, 'journal_entries', rowKey('journal_entries', { id: ENTRY }), {
      kind: 'insert',
      payload: { id: ENTRY },
    });
    await createSyncer({ db, api: failingServer(), isOffline: () => Promise.resolve(false) })();
    expect(useSyncStatus.getState().unsynced).toBe(1);
  });
});
