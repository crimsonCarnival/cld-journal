import type { SqlValue } from '@journal/data';

/** Messages from the app to the database worker. */
export type DbRequest =
  | { id: number; op: 'open'; filename: string }
  | { id: number; op: 'exec'; sql: string }
  | { id: number; op: 'run' | 'all' | 'first'; sql: string; params: SqlValue[] }
  | { id: number; op: 'close' }
  | { id: number; op: 'delete'; filename: string };

/**
 * Replies. A failure carries only a code (an SQLite result code name, or a
 * fixed word): SQLite's messages can quote SQL and bound values, which are
 * journal content.
 */
export type DbResponse =
  { id: number; ok: true; value: unknown } | { id: number; ok: false; code: string };

/** A request before the transport numbers it. */
export type DbCall = DbRequest extends infer R
  ? R extends { id: number }
    ? Omit<R, 'id'>
    : never
  : never;
