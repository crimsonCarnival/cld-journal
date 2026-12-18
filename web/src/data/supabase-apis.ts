import { createSupabaseSyncApi, type SyncApi } from '@journal/data';

import { getSupabase } from '@/supabase/browser-client';

let syncApi: SyncApi | null = null;

/** The shared sync engine's server side, over the browser's Supabase client. */
export function webSyncApi(): SyncApi {
  return (syncApi ??= createSupabaseSyncApi(getSupabase()));
}
