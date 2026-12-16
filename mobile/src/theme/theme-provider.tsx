import { colors, type ColorScheme, type ColorTokens } from '@journal/design-tokens';
import {
  DarkTheme,
  DefaultTheme,
  ThemeProvider as NavigationThemeProvider,
  type Theme,
} from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { vars } from 'nativewind';
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { Platform, useColorScheme, View } from 'react-native';

import { usePreferences } from '@/stores/preferences';

type ThemeValue = { scheme: ColorScheme; colors: ColorTokens };

const ThemeContext = createContext<ThemeValue | null>(null);

/** camelCase token → `--color-kebab-case` CSS variable used by tailwind.config.js. */
function toCssVars(tokens: ColorTokens): Record<`--${string}`, string> {
  return Object.fromEntries(
    Object.entries(tokens).map(([name, value]) => [
      `--color-${name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`,
      value,
    ]),
  );
}

const cssVars = { light: vars(toCssVars(colors.light)), dark: vars(toCssVars(colors.dark)) };

function navigationTheme(scheme: ColorScheme, c: ColorTokens): Theme {
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return {
    ...base,
    colors: {
      ...base.colors,
      primary: c.accent,
      background: c.background,
      card: c.surface,
      text: c.text,
      border: c.border,
      notification: c.danger,
    },
  };
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const preference = usePreferences((s) => s.theme);
  const system = useColorScheme();
  const scheme: ColorScheme =
    preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;

  const value = useMemo(() => ({ scheme, colors: colors[scheme] }), [scheme]);
  const navTheme = useMemo(() => navigationTheme(scheme, colors[scheme]), [scheme]);

  return (
    <ThemeContext.Provider value={value}>
      <NavigationThemeProvider value={navTheme}>
        {/* CSS variables cascade to every NativeWind className below this view. */}
        <View style={[{ flex: 1 }, cssVars[scheme]]}>
          <StatusBar
            hidden={Platform.OS === 'android'}
            style={scheme === 'dark' ? 'light' : 'dark'}
          />

          {children}
        </View>
      </NavigationThemeProvider>
    </ThemeContext.Provider>
  );
}

/** Raw token values, for props that can't take a className (icon colors, navigation options). */
export function useTheme(): ThemeValue {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme must be used inside ThemeProvider');
  return value;
}
