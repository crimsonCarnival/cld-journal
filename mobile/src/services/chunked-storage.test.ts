import { describe, expect, it } from 'vitest';

import { CHUNK_SIZE, createChunkedStorage, type KeyValueStore } from './chunked-storage';

function memoryStore() {
  const data = new Map<string, string>();
  const store: KeyValueStore = {
    getItem: (k) => Promise.resolve(data.get(k) ?? null),
    setItem: (k, v) => {
      data.set(k, v);
      return Promise.resolve();
    },
    removeItem: (k) => {
      data.delete(k);
      return Promise.resolve();
    },
  };
  return { data, store };
}

const big = (char: string) => char.repeat(CHUNK_SIZE * 2 + 10);

describe('createChunkedStorage', () => {
  it('round-trips a value larger than one chunk', async () => {
    const { data, store } = memoryStore();
    const storage = createChunkedStorage(store);
    await storage.setItem('session', big('a'));

    expect(await storage.getItem('session')).toBe(big('a'));
    expect(data.size).toBe(4); // meta + 3 chunks
    for (const value of data.values()) expect(value.length).toBeLessThanOrEqual(CHUNK_SIZE);
  });

  it('returns null when nothing is stored', async () => {
    const { store } = memoryStore();
    expect(await createChunkedStorage(store).getItem('session')).toBeNull();
  });

  it('round-trips an empty string', async () => {
    const { store } = memoryStore();
    const storage = createChunkedStorage(store);
    await storage.setItem('session', '');
    expect(await storage.getItem('session')).toBe('');
  });

  it('replaces the previous value and deletes its chunks', async () => {
    const { data, store } = memoryStore();
    const storage = createChunkedStorage(store);
    await storage.setItem('session', big('a'));
    await storage.setItem('session', 'short');

    expect(await storage.getItem('session')).toBe('short');
    expect(data.size).toBe(2); // meta + 1 chunk
  });

  it('keeps the old value if a write dies before the meta flips', async () => {
    const { store } = memoryStore();
    const storage = createChunkedStorage(store);
    await storage.setItem('session', 'old');

    let writes = 0;
    const crashing: KeyValueStore = {
      ...store,
      setItem: (k, v) =>
        ++writes === 2 ? Promise.reject(new Error('crash')) : store.setItem(k, v),
    };
    await expect(createChunkedStorage(crashing).setItem('session', big('b'))).rejects.toThrow();

    expect(await storage.getItem('session')).toBe('old');
  });

  it('treats a missing chunk or corrupt meta as signed out', async () => {
    const { data, store } = memoryStore();
    const storage = createChunkedStorage(store);
    await storage.setItem('session', big('a'));
    data.delete('session.v1.1');
    expect(await storage.getItem('session')).toBeNull();

    data.set('session.meta', '{not json');
    expect(await storage.getItem('session')).toBeNull();
  });

  it('removeItem deletes meta and every chunk', async () => {
    const { data, store } = memoryStore();
    const storage = createChunkedStorage(store);
    await storage.setItem('session', big('a'));
    await storage.removeItem('session');
    expect(data.size).toBe(0);
  });
});
