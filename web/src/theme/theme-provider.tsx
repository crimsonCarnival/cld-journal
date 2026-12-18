'use client';

import { colors, type ColorScheme, type ColorTokens } from '@journal/design-tokens';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import { usePreferences } from '@/stores/preferences';

import { resolveScheme } from './resolve';

type ThemeValue = { scheme: ColorScheme; colors: ColorTokens };

const ThemeContext = createContext<ThemeValue | null>(null);

const DARK_QUERY = '(prefers-color-scheme: dark)';
const subscribe = (onChange: () => void) => {
  const media = window.matchMedia(DARK_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
};

/**
 * Applies the theme preference. With 'system' the page carries no
 * data-theme, so the stylesheet's prefers-color-scheme rule decides, live
 * and from the first paint; 'light' and 'dark' set data-theme on <html>.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const preference = usePreferences((s) => s.theme);
  const systemDark = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(DARK_QUERY).matches,
    () => false,
  );
  const scheme = resolveScheme(preference, systemDark);

  useEffect(() => {
    const root = document.documentElement;
    if (preference === 'system') delete root.dataset.theme;
    else root.dataset.theme = preference;
    // Native controls and scrollbars follow the same scheme.
    root.style.colorScheme = scheme;
  }, [preference, scheme]);

  const value = useMemo(() => ({ scheme, colors: colors[scheme] }), [scheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** Raw token values, for the few places a class can't reach. */
export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider');
  return value;
}
