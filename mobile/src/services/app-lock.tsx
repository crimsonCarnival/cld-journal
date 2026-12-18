import { shouldLockOnResume } from '@journal/core';
import * as SecureStore from 'expo-secure-store';
import { Lock } from 'lucide-react-native';
import { useEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { AppState, Pressable, Text, View } from 'react-native';
import { create } from 'zustand';

import { useTheme } from '@/theme/theme-provider';

import { authenticate, deviceAuthLevel } from './device-auth';

// Optional app lock. It hides the journal behind the device's biometrics or
// PIN; it does not encrypt anything (docs/SECURITY.md, "App lock"). The
// setting is per device: whether it can work depends on this device's own
// screen lock.

type AppLockState = {
  /** null until read for the signed-in account. */
  enabled: boolean | null;
  locked: boolean;
  /** The app is not in the foreground: cover the content in the app switcher. */
  covered: boolean;
};

export const useAppLock = create<AppLockState>()(() => ({
  enabled: null,
  locked: true,
  covered: false,
}));

const key = (userId: string) => `app-lock.${userId}`;

/** Removes the setting of an account that no longer exists. */
export async function forgetAppLock(userId: string): Promise<void> {
  await SecureStore.deleteItemAsync(key(userId)).catch(() => undefined);
}

async function load(userId: string) {
  const enabled = (await SecureStore.getItemAsync(key(userId)).catch(() => null)) === 'on';
  // A cold start is always locked when the lock is on.
  useAppLock.setState({ enabled, locked: enabled });
}

export type ToggleResult = 'ok' | 'cancelled' | 'noScreenLock' | 'unavailable';

/** Turning the lock on or off both require unlocking once, so it is really the owner. */
export async function setAppLock(
  userId: string,
  on: boolean,
  prompt: { message: string; cancel: string },
): Promise<ToggleResult> {
  const level = await deviceAuthLevel();
  if (on && level === 'none') return 'noScreenLock';
  if (level === 'unavailable') return 'unavailable';
  const outcome = await authenticate(prompt.message, prompt.cancel);
  if (outcome !== 'success') return outcome === 'unavailable' ? 'unavailable' : 'cancelled';
  if (on) await SecureStore.setItemAsync(key(userId), 'on');
  else await SecureStore.deleteItemAsync(key(userId));
  useAppLock.setState({ enabled: on, locked: false });
  return 'ok';
}

/** Covers the signed-in app while it is locked, loading, or in the app switcher. */
export function AppLockGate({ userId, children }: { userId: string; children: ReactNode }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { enabled, locked, covered } = useAppLock();
  const backgroundedAt = useRef<number | null>(null);
  const prompting = useRef(false);

  useEffect(() => {
    useAppLock.setState({ enabled: null, locked: true, covered: false });
    void load(userId);
  }, [userId]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const { enabled: on } = useAppLock.getState();
      if (state === 'active') {
        const lock = shouldLockOnResume(on === true, backgroundedAt.current, Date.now());
        backgroundedAt.current = null;
        useAppLock.setState((s) => ({ covered: false, locked: s.locked || lock }));
      } else {
        // The biometric prompt itself makes iOS "inactive": do not restart
        // the timer for it.
        if (state === 'background' && !prompting.current) backgroundedAt.current ??= Date.now();
        if (on) useAppLock.setState({ covered: true });
      }
    });
    return () => sub.remove();
  }, []);

  const unlock = async () => {
    if (prompting.current) return;
    prompting.current = true;
    try {
      const outcome = await authenticate(t('appLock.prompt'), t('common.cancel'));
      // Without the native module the lock could never open: let the user in.
      if (outcome === 'success' || outcome === 'unavailable')
        useAppLock.setState({ locked: false });
    } finally {
      prompting.current = false;
    }
  };

  const showLock = enabled === true && locked;
  useEffect(() => {
    if (showLock && !covered) void unlock();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- prompt once per lock
  }, [showLock]);

  const hidden = enabled === null || showLock || covered;
  return (
    <View style={{ flex: 1 }}>
      <View
        style={{ flex: 1 }}
        importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'}
        accessibilityElementsHidden={hidden}
      >
        {children}
      </View>
      {hidden ? (
        <View className="absolute inset-0 items-center justify-center gap-6 bg-background px-8">
          <Lock color={colors.text} size={36} />
          <Text className="font-title text-3xl text-text">{t('common.appName')}</Text>
          {showLock ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => void unlock()}
              className="min-h-14 justify-center rounded-full bg-accent px-8 active:opacity-80"
            >
              <Text className="font-label text-lg text-on-accent">{t('appLock.unlock')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
