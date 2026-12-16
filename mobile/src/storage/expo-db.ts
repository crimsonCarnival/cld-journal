import * as SQLite from 'expo-sqlite';

import { migrate } from './schema';
import { syncEmotionTerms } from './search';
import type { SqlDb } from './sql';

// `txn` inside withExclusiveTransactionAsync is a SQLiteDatabase subclass.
function wrap(db: SQLite.SQLiteDatabase, inTransaction: boolean): SqlDb {
  const self: SqlDb = {
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params = []) => {
      const result = await db.runAsync(sql, params);
      return { changes: result.changes };
    },
    all: (sql, params = []) => db.getAllAsync(sql, params),
    first: (sql, params = []) => db.getFirstAsync(sql, params),
    transaction: async (fn) => {
      // Nested call: already exclusive, run inline.
      if (inTransaction) return fn(self);
      let result!: Awaited<ReturnType<typeof fn>>;
      await db.withExclusiveTransactionAsync(async (txn) => {
        result = await fn(wrap(txn, true));
      });
      return result;
    },
    close: () => db.closeAsync(),
  };
  return self;
}

/** One database file per account, so accounts can never see each other's cache. */
export function databaseName(userId: string): string {
  return `journal-${userId}.db`;
}

export async function openUserDb(userId: string): Promise<SqlDb> {
  const raw = await SQLite.openDatabaseAsync(databaseName(userId));
  await raw.execAsync('PRAGMA journal_mode = WAL;');
  const db = wrap(raw, false);
  await migrate(db);
  await syncEmotionTerms(db);
  return db;
}

/** Deletes the account's local cache (sign-out). Close it first. */
export async function deleteUserDb(userId: string): Promise<void> {
  await SQLite.deleteDatabaseAsync(databaseName(userId));
}
