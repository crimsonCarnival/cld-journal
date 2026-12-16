import type { Session } from '@supabase/supabase-js';
import * as Linking from 'expo-linking';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { supabase } from './supabase';

type AuthState = { ready: boolean; session: Session | null };

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ ready: false, session: null });

  useEffect(() => {
    // onAuthStateChange fires INITIAL_SESSION once the stored session has been
    // read (and refreshed if expired), so it alone decides when we are ready.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setState({ ready: true, session });
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}

/**
 * Where email links send the user back to. `journal://auth/callback` in a
 * build, `exp://…/--/auth/callback` in Expo Go. Both match the redirect
 * allow-list in supabase/config.jsonc.
 */
export function authRedirectUrl(): string {
  return Linking.createURL('auth/callback');
}

export type AuthErrorKey =
  | 'auth.errors.invalidCredentials'
  | 'auth.errors.emailNotConfirmed'
  | 'auth.errors.weakPassword'
  | 'auth.errors.samePassword'
  | 'auth.errors.rateLimited'
  | 'auth.errors.emailRateLimited'
  | 'auth.errors.emailInvalid'
  | 'auth.errors.emailNotAuthorized'
  | 'errors.network'
  | 'errors.serverUnavailable'
  | 'errors.unexpected';

/** Maps a Supabase Auth error to a translated message key. Never shows raw server text. */
export function authErrorKey(error: {
  code?: string;
  name?: string;
  status?: number;
}): AuthErrorKey {
  switch (error.code) {
    case 'invalid_credentials':
      return 'auth.errors.invalidCredentials';
    case 'email_not_confirmed':
      return 'auth.errors.emailNotConfirmed';
    case 'weak_password':
      return 'auth.errors.weakPassword';
    case 'same_password':
      return 'auth.errors.samePassword';
    case 'email_address_invalid':
      return 'auth.errors.emailInvalid';
    case 'email_address_not_authorized':
      return 'auth.errors.emailNotAuthorized';
    case 'over_request_rate_limit':
      return 'auth.errors.rateLimited';
    case 'over_email_send_rate_limit':
      return 'auth.errors.emailRateLimited';
  }
  // supabase-js uses AuthRetryableFetchError both when fetch itself fails
  // (status 0: offline, DNS, timeout) and for 5xx/Cloudflare 52x from the
  // server. Telling a user with working internet that they are offline sends
  // them to debug the wrong thing.
  if (error.name === 'AuthRetryableFetchError' && error.status && error.status >= 500) {
    return 'errors.serverUnavailable';
  }
  if (error.name === 'AuthRetryableFetchError' || error.status === 0) return 'errors.network';
  if (error.status === 429) return 'auth.errors.rateLimited';
  return 'errors.unexpected';
}
