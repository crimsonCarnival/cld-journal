import { beforeEach, describe, expect, it } from 'vitest';

import {
  addAttachment,
  dueDeletions,
  listAttachments,
  markUploaded,
  removeAttachment,
} from '../storage/attachments';
import { createEntry } from '../storage/entries';
import { unsyncedCount } from '../storage/outbox';
import { migrate } from '../storage/schema';
import type { SqlDb } from '../storage/sql';
import { openTestDb } from '../storage/test-db';

import {
  classifyStorageError,
  deleteRemoved,
  uploadPending,
  type FileApi,
  type StorageError,
} from './attachment-sync';

const USER = '00000000-0000-4000-8000-000000000001';
const ENTRY = '00000000-0000-4000-8000-0000000000e1';
const id = (n: number) => `00000000-0000-4000-8000-0000000000a${n}`;

/** In-memory storage bucket. `failures` maps a local name to the error its upload gets. */
function fakeStorage(failures: Record<string, StorageError | 'throw'> = {}) {
  const objects = new Set<string>();
  let removeError: StorageError = null;
  const api: FileApi = {
    upload: (path, localName) => {
      const failure = failures[localName];
      if (failure === 'throw') return Promise.reject(new Error('offline'));
      if (failure) return Promise.resolve(failure);
      objects.add(path);
      return Promise.resolve(null);
    },
    remove: (paths) => {
      if (removeError) return Promise.resolve(removeError);
      paths.forEach((p) => objects.delete(p));
      return Promise.resolve(null);
    },
  };
  return {
    api,
    objects,
    failRemoves: (error: StorageError) => {
      removeError = error;
    },
  };
}

let db: SqlDb;
beforeEach(async () => {
  db = openTestDb();
  await migrate(db);
  await createEntry(db, { id: ENTRY, journalAt: '2026-12-16T10:00:00Z', entryTimezone: 'UTC' });
});

const add = (n: number) =>
  addAttachment(db, {
    id: id(n),
    userId: USER,
    entryId: ENTRY,
    originalFilename: `photo${n}.jpg`,
    mimeType: 'image/jpeg',
    sizeBytes: 100,
    localName: `f${n}.jpg`,
  });

const states = async () => (await listAttachments(db, ENTRY)).map((a) => a.uploadState);

describe('classifyStorageError', () => {
  it('retries network, auth, throttling and server errors', () => {
    for (const status of [undefined, 0, 401, 408, 429, 500, 503]) {
      expect(classifyStorageError({ status })).toBe('retry');
    }
  });
  it('gives up on refusals that will not change', () => {
    for (const status of [400, 403, 413, 415]) {
      expect(classifyStorageError({ status })).toBe('rejected');
    }
  });
});

describe('uploadPending', () => {
  it('uploads files and queues their rows', async () => {
    await add(1);
    const storage = fakeStorage();
    expect(await uploadPending(db, storage.api)).toBe(1);
    expect(storage.objects.size).toBe(1);
    expect(await states()).toEqual(['uploaded']);
  });

  it('keeps going past a failing file', async () => {
    await add(1);
    await add(2);
    await add(3);
    const storage = fakeStorage({ 'f1.jpg': 'throw', 'f2.jpg': { status: 413 } });
    expect(await uploadPending(db, storage.api)).toBe(1);
    expect(await states()).toEqual(['pending', 'failed', 'uploaded']);
  });

  it('uploads again after a crash between upload and bookkeeping', async () => {
    await add(1);
    const storage = fakeStorage();
    // First run "crashes": the object is stored but the row never flips.
    await storage.api.upload(`${USER}/${id(1)}/photo1.jpg`, 'f1.jpg', 'image/jpeg');
    expect(await uploadPending(db, storage.api)).toBe(1);
    expect(storage.objects.size).toBe(1);
  });

  it('counts unsent files as unsynced, so sign-out warns', async () => {
    await add(1);
    expect(await unsyncedCount(db)).toBe(2);
    await uploadPending(db, fakeStorage({ 'f1.jpg': 'throw' }).api);
    expect(await unsyncedCount(db)).toBe(2);
  });
});

describe('deleteRemoved', () => {
  it('deletes objects of removed attachments, retrying on failure', async () => {
    await add(1);
    const storage = fakeStorage();
    await uploadPending(db, storage.api);
    await removeAttachment(db, id(1));

    storage.failRemoves({});
    await deleteRemoved(db, storage.api, () => 1_000);
    expect(storage.objects.size).toBe(1);
    expect(await dueDeletions(db, 1_000)).toEqual([]); // backing off

    storage.failRemoves(null);
    await deleteRemoved(db, storage.api, () => 1_000 + 3_600_000);
    expect(storage.objects.size).toBe(0);
    expect(await dueDeletions(db, Number.MAX_SAFE_INTEGER)).toEqual([]);
  });

  it('does nothing when no deletion is due', async () => {
    await add(1);
    await markUploaded(db, { id: id(1), storagePath: `${USER}/${id(1)}/photo1.jpg` });
    await deleteRemoved(db, fakeStorage().api);
    expect(await states()).toEqual(['uploaded']);
  });
});
