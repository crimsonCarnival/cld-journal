import type { Database } from '@journal/core';
import { createBrowserClient } from '@supabase/ssr';
import type { SupabaseClient } from '@supabase/supabase-js';

import { publicEnv } from '@/env';

let client: SupabaseClient<Database> | null = null;

/**
 * The browser's Supabase client. The session lives in cookies (so the proxy
 * can see it); email links use PKCE, whose code verifier is also a cookie,
 * so a link only works in the browser that requested it.
 */
export function getSupabase(): SupabaseClient<Database> {
  if (!client) {
    const { supabaseUrl, supabasePublishableKey } = publicEnv();
    client = createBrowserClient<Database>(supabaseUrl, supabasePublishableKey);
  }
  return client;
}
