// The slice of SQLite the storage layer uses. The app implements it with
// expo-sqlite (expo-db.ts); tests implement it with Node's built-in
// node:sqlite (test-db.ts), so repositories run against real SQL in Vitest.

export type SqlValue = string | number | null;

export type SqlDb = {
  exec: (sql: string) => Promise<void>;
  run: (sql: string, params?: SqlValue[]) => Promise<{ changes: number }>;
  all: <T>(sql: string, params?: SqlValue[]) => Promise<T[]>;
  first: <T>(sql: string, params?: SqlValue[]) => Promise<T | null>;
  /**
   * Runs `fn` in an exclusive transaction: nothing else touches the database
   * until it commits or rolls back. Use the `tx` handle inside, not the outer db.
   */
  transaction: <T>(fn: (tx: SqlDb) => Promise<T>) => Promise<T>;
  close: () => Promise<void>;
};
