import 'react-native-url-polyfill/auto';
// Before createClient: PKCE needs WebCrypto (see webcrypto.ts).
import './webcrypto';

import type { Database } from '@journal/core';
import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { AppState, Platform } from 'react-native';

import { createChunkedStorage } from './chunked-storage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
// Publishable key: public by design. RLS protects the data, not this value.
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !publishableKey) {
  throw new Error(
    'Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. See .env.example.',
  );
}

// Native: tokens live in the Keychain / Keystore. Web (dev preview only; the
// real web client is the future Next.js app): SecureStore does not exist
// there, so supabase-js falls back to localStorage.
const storage =
  Platform.OS === 'web'
    ? undefined
    : createChunkedStorage({
        getItem: (key) => SecureStore.getItemAsync(key),
        setItem: (key, value) => SecureStore.setItemAsync(key, value),
        removeItem: (key) => SecureStore.deleteItemAsync(key),
      });

export const supabase = createClient<Database>(url, publishableKey, {
  auth: {
    storage,
    persistSession: true,
    autoRefreshToken: true,
    // Email links arrive as deep links and are exchanged explicitly in
    // app/auth/callback.tsx; there is no browser URL to parse.
    detectSessionInUrl: false,
    flowType: 'pkce',
  },
});

// Timers do not run reliably in the background on mobile. Refresh only while
// the app is in the foreground; supabase-js refreshes an expired session on
// resume.
if (Platform.OS !== 'web') {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
}
