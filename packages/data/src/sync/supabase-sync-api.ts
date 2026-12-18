import type { Database } from '@journal/core';
import type { SupabaseClient } from '@supabase/supabase-js';

import type { SyncApi } from './sync-engine';

const REVISIONED = new Set(['journal_entries']);

const toPushError = (error: { code?: string } | null, status: number) =>
  error ? { code: error.code, status } : null;

/** The sync engine's server side, over the app's Supabase client. */
export function createSupabaseSyncApi(supabase: SupabaseClient<Database>): SyncApi {
  // The engine addresses tables by name at runtime, which the generated
  // Database types cannot express. This untyped view is confined to this file;
  // row shapes are checked by the server (constraints, RLS) and on pull.
  const db = supabase as unknown as SupabaseClient;

  return {
    async horizon() {
      const { data, error } = await supabase.rpc('sync_horizon');
      if (error) throw error;
      return data;
    },

    async pullPage(table, after, horizon) {
      const { data, error } = await supabase.rpc('sync_pull', {
        p_table: table,
        p_after_txid: after.txid,
        p_after_seq: after.seq,
        p_horizon: horizon,
      });
      if (error) throw error;
      return data;
    },

    async insert(table, payload) {
      const { error, status } = await db.from(table).insert(payload);
      return { error: toPushError(error, status) };
    },

    async update(table, key, baseRevision, patch) {
      let query = db.from(table).update(patch).match(key);
      if (baseRevision !== null) query = query.eq('revision', baseRevision);
      const columns = REVISIONED.has(table) ? 'revision' : Object.keys(key).join(',');
      const { data, error, status } = await query.select(columns);
      if (error) return { matched: false, revision: null, error: toPushError(error, status) };
      // select() with a runtime column list is typed as an error marker; the
      // rows are plain objects at runtime.
      const row = (data as unknown as Record<string, unknown>[])[0];
      return {
        matched: row !== undefined,
        revision: typeof row?.revision === 'number' ? row.revision : null,
        error: null,
      };
    },

    async remove(table, key, baseRevision) {
      let query = db.from(table).delete().match(key);
      if (baseRevision !== null) query = query.eq('revision', baseRevision);
      const { data, error, status } = await query.select(Object.keys(key).join(','));
      if (error) return { matched: false, error: toPushError(error, status) };
      return { matched: (data as unknown[]).length > 0, error: null };
    },

    async fetchRow(table, key) {
      const { data, error } = await db.from(table).select('*').match(key).maybeSingle();
      if (error) throw error;
      return data as Record<string, unknown> | null;
    },
  };
}
