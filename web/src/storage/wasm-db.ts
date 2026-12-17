import type { SqlDb, SqlValue } from '@journal/data';

import type { DbCall } from './db-protocol';

/** Sends one request to the database worker; rejects with a code-only error. */
export type DbSend = (call: DbCall) => Promise<unknown>;

/**
 * SqlDb over the database worker. The worker answers one request at a time,
 * but a transaction spans several requests, so this side keeps a lock:
 * while a transaction is open, other calls wait until it commits or rolls
 * back. Inside, `fn` gets a handle that bypasses the lock.
 */
export function createWasmDb(send: DbSend): SqlDb {
  let tail: Promise<unknown> = Promise.resolve();
  const locked = <T>(fn: () => Promise<T>): Promise<T> => {
    const result = tail.then(fn);
    tail = result.catch(() => undefined);
    return result;
  };

  const handle = (inTransaction: boolean): SqlDb => {
    const call = <T>(fn: () => Promise<T>) => (inTransaction ? fn() : locked(fn));
    const self: SqlDb = {
      exec: (sql) => call(() => send({ op: 'exec', sql }).then(() => undefined)),
      run: (sql, params: SqlValue[] = []) =>
        call(() => send({ op: 'run', sql, params }) as Promise<{ changes: number }>),
      all: <T>(sql: string, params: SqlValue[] = []) =>
        call(() => send({ op: 'all', sql, params }) as Promise<T[]>),
      first: <T>(sql: string, params: SqlValue[] = []) =>
        call(() => send({ op: 'first', sql, params }) as Promise<T | null>),
      transaction: (fn) => {
        // Nested call: already exclusive, run inline (same as expo-db.ts).
        if (inTransaction) return fn(self);
        return locked(async () => {
          await send({ op: 'exec', sql: 'BEGIN IMMEDIATE' });
          try {
            const result = await fn(handle(true));
            await send({ op: 'exec', sql: 'COMMIT' });
            return result;
          } catch (error) {
            await send({ op: 'exec', sql: 'ROLLBACK' }).catch(() => undefined);
            throw error;
          }
        });
      },
      close: () => call(() => send({ op: 'close' }).then(() => undefined)),
    };
    return self;
  };

  return handle(false);
}
