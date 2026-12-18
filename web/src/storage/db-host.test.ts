import type { Sqlite3Static } from '@sqlite.org/sqlite-wasm';
import { describe, expect, it, vi } from 'vitest';

import { createDbHost } from './db-host';

// A pool install that fails, as it does while another tab's worker still
// holds the pool's files.
const lockedPool = () => {
  const install = vi.fn(() => Promise.reject(new Error('NoModificationAllowedError')));
  const sqlite3 = {
    installOpfsSAHPoolVfs: install,
    SQLite3Error: class extends Error {},
    capi: { sqlite3_js_rc_str: () => 'SQLITE_ERROR' },
  } as unknown as Sqlite3Static;
  return { install, handle: createDbHost(sqlite3, 'opfs-sahpool') };
};

describe('createDbHost (OPFS pool)', () => {
  it('never lets a failed install delete the pool, and retries it for real', async () => {
    const { install, handle } = lockedPool();
    const reply = await handle({ id: 1, op: 'open', filename: 'journal-a.db' });
    expect(reply).toEqual({ id: 1, ok: false, code: 'opfs-unavailable' });
    // The library's default removes the whole pool directory (every
    // account's journal) when an install fails, and caches the failure.
    expect(install).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'journal',
        preserveOnInitFailure: true,
        forceReinitIfPreviouslyFailed: true,
      }),
    );
  });
});
