// Test-only SqlDb over node:sqlite (Node >= 22.13). Never imported by the app.
/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

import type { SqlDb, SqlValue } from './sql';

const bind = (params: SqlValue[] = []) => params as SQLInputValue[];

export function openTestDb(): SqlDb {
  const raw = new DatabaseSync(':memory:');

  const db: SqlDb = {
    exec: (sql) => {
      raw.exec(sql);
      return Promise.resolve();
    },
    run: (sql, params) => {
      const result = raw.prepare(sql).run(...bind(params));
      return Promise.resolve({ changes: Number(result.changes) });
    },
    all: <T>(sql: string, params?: SqlValue[]) =>
      Promise.resolve(raw.prepare(sql).all(...bind(params)) as T[]),
    first: <T>(sql: string, params?: SqlValue[]) =>
      Promise.resolve((raw.prepare(sql).get(...bind(params)) as T | undefined) ?? null),
    transaction: async (fn) => {
      raw.exec('BEGIN IMMEDIATE');
      try {
        const result = await fn(db);
        raw.exec('COMMIT');
        return result;
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    },
    close: () => {
      raw.close();
      return Promise.resolve();
    },
  };
  return db;
}
