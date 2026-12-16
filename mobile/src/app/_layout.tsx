import '@/global.css';

import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { I18nProvider } from '@/i18n/i18n-provider';
import { AppLockGate } from '@/services/app-lock';
import { AuthProvider, useAuth } from '@/services/auth';
import { DataProvider } from '@/services/data-provider';
import { FONT_URLS } from '@/theme/fonts';
import { ThemeProvider } from '@/theme/theme-provider';

void SplashScreen.preventAutoHideAsync();

// How long the splash waits for the fonts before showing system fonts instead.
const FONT_WAIT_MS = 3000;

function RootNavigator() {
  const { ready, session } = useAuth();
  const signedIn = session !== null;
  const [loaded, fontError] = useFonts(FONT_URLS);
  const [waitedEnough, setWaitedEnough] = useState(false);
  const canRender = ready && (loaded || !!fontError || waitedEnough);

  useEffect(() => {
    const timer = setTimeout(() => setWaitedEnough(true), FONT_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (canRender) void SplashScreen.hideAsync();
  }, [canRender]);

  // Keep the splash up until the stored session has been read, so a signed-in
  // user never sees the sign-in screen flash.
  if (!canRender) return null;

  const stack = (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen
          name="entry/new"
          options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }}
        />
        <Stack.Screen name="entry/[id]" />
        <Stack.Screen name="attachment/[id]" options={{ animation: 'fade' }} />
        <Stack.Screen name="trash" />
        <Stack.Screen name="sync-issues" />
        <Stack.Screen name="export" />
        <Stack.Screen name="delete-account" />
        <Stack.Screen name="tags" />
        <Stack.Screen name="mood-history" />
        <Stack.Screen name="reset-password" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="(guest)" />
      </Stack.Protected>
      {/* Email links must open whether or not a session exists. */}
      <Stack.Screen name="auth/callback" />
    </Stack>
  );
  // Signed in: the journal sits behind the optional app lock.
  return session ? <AppLockGate userId={session.user.id}>{stack}</AppLockGate> : stack;
}

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <I18nProvider>
          <ThemeProvider>
            <AuthProvider>
              <DataProvider>
                <RootNavigator />
              </DataProvider>
            </AuthProvider>
          </ThemeProvider>
        </I18nProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
