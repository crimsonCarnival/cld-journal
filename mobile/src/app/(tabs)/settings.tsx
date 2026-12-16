import { router } from 'expo-router';
import {
  Check,
  CircleAlert,
  Download,
  CircleUserRound,
  CloudSync,
  LogOut,
  Moon,
  Smile,
  Smartphone,
  Sun,
  Tags,
  Trash2,
  UserX,
} from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, Switch, Text, View } from 'react-native';

import { LinkRow, Screen, SectionTitle } from '@/components/screen';
import { setAppLock, useAppLock } from '@/services/app-lock';
import { useAuth } from '@/services/auth';
import { signOutAndWipe, useData } from '@/services/data-provider';
import { useSyncStatus } from '@/services/sync-status';
import { unsyncedCount } from '@/storage/outbox';
import { usePreferences } from '@/stores/preferences';
import { useTheme } from '@/theme/theme-provider';

function PrivacySection() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const data = useData();
  const enabled = useAppLock((s) => s.enabled === true);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const toggle = async (on: boolean) => {
    if (!data || busy) return;
    setBusy(true);
    setMessage(null);
    const result = await setAppLock(data.userId, on, {
      message: t('appLock.prompt'),
      cancel: t('common.cancel'),
    });
    if (result === 'noScreenLock') setMessage(t('privacy.noScreenLock'));
    if (result === 'unavailable') setMessage(t('privacy.lockUnavailable'));
    setBusy(false);
  };

  return (
    <View>
      <SectionTitle>{t('privacy.title')}</SectionTitle>
      <View className="border-t border-border">
        <View className="min-h-16 flex-row items-center gap-3 border-b border-border px-1 py-3">
          <View className="flex-1 gap-1">
            <Text className="font-body text-lg text-text">{t('privacy.lock')}</Text>
            <Text className="font-body text-sm text-muted">{t('privacy.lockHelp')}</Text>
            <Text className="font-body text-sm text-muted">{t('privacy.lockOnDevice')}</Text>
            {message ? (
              <Text accessibilityLiveRegion="polite" className="font-body text-sm text-danger">
                {message}
              </Text>
            ) : null}
          </View>
          <Switch
            accessibilityLabel={t('privacy.lock')}
            value={enabled}
            disabled={busy}
            onValueChange={(on) => void toggle(on)}
            trackColor={{ true: colors.accent, false: colors.border }}
          />
        </View>
        <LinkRow
          icon={Download}
          label={t('privacy.export')}
          onPress={() => router.push('/export')}
        />
        <LinkRow
          icon={UserX}
          label={t('privacy.deleteAccount')}
          onPress={() => router.push('/delete-account')}
        />
      </View>
    </View>
  );
}

function AccountSection() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const { colors } = useTheme();
  const data = useData();
  const { status, lastSyncedAt, unsynced, conflicts, refused } = useSyncStatus();
  const issues = conflicts + refused;

  const signOut = async () => {
    if (!data) return;
    const pending = await unsyncedCount(data.db);
    if (pending === 0) {
      await signOutAndWipe(data);
      return;
    }
    Alert.alert(
      t('settings.signOutConfirm.title'),
      t('settings.signOutConfirm.body', { count: pending }),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('settings.signOutConfirm.confirm'),
          style: 'destructive',
          onPress: () => void signOutAndWipe(data),
        },
      ],
    );
  };

  const lastSynced = lastSyncedAt
    ? t('settings.lastSynced', {
        time: new Date(lastSyncedAt).toLocaleTimeString(i18n.language, {
          hour: 'numeric',
          minute: '2-digit',
        }),
      })
    : t('settings.neverSynced');

  return (
    <View className="mb-8">
      <SectionTitle>{t('settings.account')}</SectionTitle>
      <View className="gap-2 border-y border-border py-4">
        <View className="flex-row items-center gap-3">
          <CircleUserRound color={colors.accent} size={26} />
          <Text className="flex-1 font-body text-lg text-text">{session?.user.email}</Text>
        </View>
        <Text accessibilityLiveRegion="polite" className="font-body mt-1 text-sm text-muted">
          {t(`settings.syncStatus.${status}`)}
        </Text>
        <Text className="font-body text-sm text-muted">
          {unsynced > 0 ? t('settings.unsynced', { count: unsynced }) : lastSynced}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        disabled={status === 'syncing'}
        onPress={() => void data?.syncNow()}
        className="mt-3 min-h-[72px] w-full py-4 flex-row items-center justify-center gap-3 rounded-xl bg-accent px-4 active:opacity-80"
      >
        <CloudSync color={colors.onAccent} size={28} />
        <Text className="shrink font-label text-xl text-on-accent">{t('settings.syncNow')}</Text>
      </Pressable>
      {issues > 0 ? (
        <LinkRow
          icon={CircleAlert}
          label={t('syncIssues.open', { count: issues })}
          onPress={() => router.push('/sync-issues')}
        />
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={() => void signOut()}
        className="mt-3 min-h-16 flex-row items-center justify-center gap-3 rounded-xl border border-border-strong px-4 active:bg-secondary"
      >
        <LogOut color={colors.danger} size={22} />
        <Text className="shrink font-label text-lg text-danger">{t('auth.signOut')}</Text>
      </Pressable>
    </View>
  );
}

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { theme, language, setTheme, setLanguage } = usePreferences();

  const { colors } = useTheme();
  const themeIcons = { system: Smartphone, light: Sun, dark: Moon };

  return (
    <Screen title={t('tabs.settings')}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerClassName="pb-4"
      >
        <Text accessibilityRole="header" className="mb-3 mt-2 font-title text-2xl text-text">
          {t('settings.theme.label')}
        </Text>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel={t('settings.theme.label')}
          className="flex-row flex-wrap gap-2"
        >
          {(['system', 'light', 'dark'] as const).map((value) => {
            const Icon = themeIcons[value];
            const selected = theme === value;
            return (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                onPress={() => setTheme(value)}
                className={`min-h-[104px] min-w-[88px] grow basis-[28%] items-center justify-center gap-2 rounded-xl border px-2 py-4 active:opacity-80 ${selected ? 'border-accent bg-accent' : 'border-border-strong'}`}
              >
                <Icon size={26} color={selected ? colors.onAccent : colors.accent} />
                <Text
                  className={`text-center font-label text-base ${selected ? 'text-on-accent' : 'text-text'}`}
                >
                  {t(`settings.theme.${value}`)}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <SectionTitle>{t('settings.language')}</SectionTitle>
        <View className="border-t border-border">
          <View accessibilityRole="radiogroup" accessibilityLabel={t('settings.language')}>
            {(['system', 'en', 'es'] as const).map((value) => {
              const selected = language === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: selected }}
                  onPress={() => setLanguage(value)}
                  className={`min-h-16 flex-row items-center gap-3 border-b border-border px-1 py-3 active:bg-secondary`}
                >
                  <Text className="flex-1 font-body text-lg text-text">
                    {t(`settings.languageOption.${value}`)}
                  </Text>
                  <View
                    className={`size-6 items-center justify-center rounded-full border ${selected ? 'border-accent bg-accent' : 'border-border-strong'}`}
                  >
                    {selected ? <Check color={colors.onAccent} size={16} strokeWidth={3} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
        <SectionTitle>{t('tabs.journal')}</SectionTitle>
        <View className="border-t border-border">
          <LinkRow icon={Tags} label={t('tagManager.open')} onPress={() => router.push('/tags')} />
          <LinkRow
            icon={Smile}
            label={t('moodHistory.open')}
            onPress={() => router.push('/mood-history')}
          />
          <LinkRow icon={Trash2} label={t('trash.open')} onPress={() => router.push('/trash')} />
        </View>
        <PrivacySection />
        <AccountSection />
      </ScrollView>
    </Screen>
  );
}
