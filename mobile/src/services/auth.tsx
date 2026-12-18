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

// Shared with the web client.
export { authErrorKey, type AuthErrorKey } from '@journal/data';
