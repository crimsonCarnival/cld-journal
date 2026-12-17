import { migrate, syncEmotionTerms, type SqlDb } from '@journal/data';

import type { DbCall, DbResponse } from './db-protocol';
import { createWasmDb, type DbSend } from './wasm-db';

/** Raised when the worker refuses a request. `code` never contains SQL. */
export class DbError extends Error {
  constructor(readonly code: string) {
    super(`SQLite error: ${code}`);
  }
}

let worker: Worker | null = null;
let nextId = 0;
const waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

const send: DbSend = (call: DbCall) => {
  if (!worker) {
    worker = new Worker(new URL('./db.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<DbResponse>) => {
      const pending = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.ok) pending?.resolve(data.value);
      else pending?.reject(new DbError(data.code));
    };
  }
  const id = ++nextId;
  const target = worker;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    target.postMessage({ ...call, id });
  });
};

/** One database file per account, so accounts never see each other's cache. */
export function databaseName(userId: string): string {
  return `journal-${userId}.db`;
}

/** Opens the account's database in OPFS and brings its schema up to date. */
export async function openUserDb(userId: string): Promise<SqlDb> {
  await send({ op: 'open', filename: databaseName(userId) });
  const db = createWasmDb(send);
  await migrate(db);
  await syncEmotionTerms(db);
  return db;
}

/**
 * Reopens a database closed by a sign-out whose delete failed, under the
 * same SqlDb, so the page keeps working (and recreates the schema if the
 * file did go).
 */
export async function reopenUserDb(userId: string, db: SqlDb): Promise<void> {
  await send({ op: 'open', filename: databaseName(userId) });
  await migrate(db);
  await syncEmotionTerms(db);
}

/**
 * Ends the database worker. The OPFS pool holds every file of the pool
 * until its worker goes, so this is what lets another tab open the journal.
 * Close the database first.
 */
export function releaseDbWorker(): void {
  worker?.terminate();
  worker = null;
  for (const pending of waiting.values()) pending.reject(new DbError('released'));
  waiting.clear();
}

/** Deletes the account's local cache (explicit sign-out). Close it first. */
export async function deleteUserDb(userId: string): Promise<void> {
  await send({ op: 'delete', filename: databaseName(userId) });
}
