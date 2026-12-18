import type { Database, SAHPoolUtil, Sqlite3Static } from '@sqlite.org/sqlite-wasm';

import type { DbRequest, DbResponse } from './db-protocol';

/** Where database files live: OPFS (the app) or memory (tests in Node). */
export type DbStorage = 'opfs-sahpool' | 'memory';

/**
 * The database worker's request handler: one open database at a time,
 * requests answered in arrival order. Kept free of `self`/postMessage so
 * tests can drive it directly.
 */
export function createDbHost(
  sqlite3: Sqlite3Static,
  storage: DbStorage,
): (req: DbRequest) => Promise<DbResponse> {
  let pool: Promise<SAHPoolUtil> | null = null;
  let db: Database | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  // The SAH pool keeps no directories; every name is an absolute path.
  const path = (filename: string) => `/${filename}`;
  // forceReinitIfPreviouslyFailed exists at runtime (3.55) but is missing
  // from the bundled types, hence a plain object instead of a literal.
  const poolOptions = {
    name: 'journal',
    // The default deletes the whole pool directory (every account's
    // journal, unsynced changes included) when an install fails, which
    // happens while another tab's worker still holds the files.
    preserveOnInitFailure: true,
    // The library caches a failed install; retry it once the files are free.
    forceReinitIfPreviouslyFailed: true,
  };
  const getPool = () => (pool ??= sqlite3.installOpfsSAHPoolVfs(poolOptions));
  const current = () => {
    if (!db) throw new HostError('not-open');
    return db;
  };
  const bind = (params: unknown[]) => (params.length ? (params as never) : undefined);

  async function handle(req: DbRequest): Promise<unknown> {
    switch (req.op) {
      case 'open': {
        db?.close();
        if (storage === 'memory') {
          db = new sqlite3.oo1.DB(':memory:');
        } else {
          const util = await getPool().catch(() => {
            pool = null;
            throw new HostError('opfs-unavailable');
          });
          db = new util.OpfsSAHPoolDb(path(req.filename));
        }
        return null;
      }
      case 'exec':
        current().exec(req.sql);
        return null;
      case 'run': {
        const target = current();
        target.exec({ sql: req.sql, bind: bind(req.params) });
        return { changes: target.changes() };
      }
      case 'all':
        return current().selectObjects(req.sql, bind(req.params));
      case 'first':
        return current().selectObject(req.sql, bind(req.params)) ?? null;
      case 'close':
        db?.close();
        db = null;
        return null;
      case 'delete':
        if (storage === 'opfs-sahpool') {
          const util = await getPool();
          for (const suffix of ['', '-journal', '-wal']) util.unlink(path(req.filename + suffix));
        }
        return null;
    }
  }

  const codeOf = (error: unknown): string => {
    if (error instanceof HostError) return error.code;
    if (error instanceof sqlite3.SQLite3Error)
      return sqlite3.capi.sqlite3_js_rc_str(error.resultCode);
    return 'unknown';
  };

  return (req) => {
    const reply = queue.then(async (): Promise<DbResponse> => {
      try {
        return { id: req.id, ok: true, value: await handle(req) };
      } catch (error) {
        return { id: req.id, ok: false, code: codeOf(error) };
      }
    });
    queue = reply;
    return reply;
  };
}

class HostError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
