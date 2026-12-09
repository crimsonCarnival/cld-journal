// Stores values too large for one secure-storage slot by splitting them into
// chunks. Supabase sessions (access + refresh token + user JSON) often exceed
// the ~2 KB that expo-secure-store handles reliably on every platform.
//
// Crash safety: a write puts the new chunks under a NEW version, then flips
// the meta record, then deletes the previous version. If the app dies at any
// point, the meta still names a complete set of chunks, so the user is never
// left with half a session (which would sign them out).

/** The subset of a key-value store this module needs (SecureStore in the app, a Map in tests). */
export type KeyValueStore = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

type Meta = { v: number; n: number };

export const CHUNK_SIZE = 1800;

// SecureStore keys may contain only alphanumerics, ".", "-" and "_".
const metaKey = (key: string) => `${key}.meta`;
const chunkKey = (key: string, version: number, i: number) => `${key}.v${version}.${i}`;

function parseMeta(raw: string | null): Meta | null {
  if (raw === null) return null;
  try {
    const meta = JSON.parse(raw) as Partial<Meta>;
    if (Number.isInteger(meta.v) && Number.isInteger(meta.n) && meta.n! >= 0) {
      return { v: meta.v!, n: meta.n! };
    }
  } catch {
    // Corrupt meta is treated as "nothing stored".
  }
  return null;
}

async function removeChunks(store: KeyValueStore, key: string, meta: Meta) {
  for (let i = 0; i < meta.n; i++) await store.removeItem(chunkKey(key, meta.v, i));
}

export function createChunkedStorage(store: KeyValueStore): KeyValueStore {
  return {
    async getItem(key) {
      const meta = parseMeta(await store.getItem(metaKey(key)));
      if (!meta) return null;
      let value = '';
      for (let i = 0; i < meta.n; i++) {
        const chunk = await store.getItem(chunkKey(key, meta.v, i));
        if (chunk === null) return null; // incomplete set: treat as signed out
        value += chunk;
      }
      return value;
    },

    async setItem(key, value) {
      const previous = parseMeta(await store.getItem(metaKey(key)));
      const next: Meta = { v: (previous?.v ?? 0) + 1, n: Math.ceil(value.length / CHUNK_SIZE) };
      for (let i = 0; i < next.n; i++) {
        const chunk = value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
        await store.setItem(chunkKey(key, next.v, i), chunk);
      }
      await store.setItem(metaKey(key), JSON.stringify(next));
      if (previous) await removeChunks(store, key, previous);
    },

    async removeItem(key) {
      const meta = parseMeta(await store.getItem(metaKey(key)));
      await store.removeItem(metaKey(key));
      if (meta) await removeChunks(store, key, meta);
    },
  };
}
