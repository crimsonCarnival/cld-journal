'use client';

import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import { getSupabase } from '@/supabase/browser-client';

type AuthState = { ready: boolean; session: Session | null };

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ ready: false, session: null });

  useEffect(() => {
    // INITIAL_SESSION fires once the stored session has been read (and
    // refreshed if expired), so it alone decides when we are ready.
    const { data } = getSupabase().auth.onAuthStateChange((_event, session) => {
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
