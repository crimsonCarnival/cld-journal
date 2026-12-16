import type { LanguagePreference } from '@journal/i18n';
import { router } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';

import { TextButton } from '@/components/form';
import { Screen } from '@/components/screen';
import { useAuth } from '@/services/auth';
import { signOutAndWipe, useData } from '@/services/data-provider';
import { useSyncStatus } from '@/services/sync-status';
import { unsyncedCount } from '@/storage/outbox';
import { usePreferences, type ThemePreference } from '@/stores/preferences';
import { useTheme } from '@/theme/theme-provider';

type Option<T extends string> = { value: T; label: string };

function OptionGroup<T extends string>({
  title,
  options,
  selected,
  onSelect,
}: {
  title: string;
  options: Option<T>[];
  selected: T;
  onSelect: (value: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View className="mt-6">
      <Text accessibilityRole="header" className="mb-2 text-sm font-medium uppercase text-muted">
        {title}
      </Text>
      <View
        accessibilityRole="radiogroup"
        className="overflow-hidden rounded-lg border border-border bg-surface"
      >
        {options.map((option, i) => {
          const isSelected = option.value === selected;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: isSelected }}
              onPress={() => onSelect(option.value)}
              className={`min-h-12 flex-row items-center justify-between px-4 active:bg-secondary ${
                i > 0 ? 'border-t border-border' : ''
              }`}
            >
              <Text className="text-base text-text">{option.label}</Text>
              {isSelected ? <Check color={colors.accent} size={20} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function AccountSection() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const data = useData();
  const { status, lastSyncedAt, unsynced } = useSyncStatus();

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
    <View className="mb-8 mt-6">
      <Text accessibilityRole="header" className="mb-2 text-sm font-medium uppercase text-muted">
        {t('settings.account')}
      </Text>
      <View className="rounded-lg border border-border bg-surface px-4 py-3">
        <Text className="text-base text-text">{session?.user.email}</Text>
        <Text accessibilityLiveRegion="polite" className="mt-1 text-sm text-muted">
          {t(`settings.syncStatus.${status}`)}
        </Text>
        <Text className="text-sm text-muted">
          {unsynced > 0 ? t('settings.unsynced', { count: unsynced }) : lastSynced}
        </Text>
      </View>
      <TextButton label={t('settings.syncNow')} onPress={() => void data?.syncNow()} />
      <TextButton label={t('auth.signOut')} onPress={() => void signOut()} />
    </View>
  );
}

export default function SettingsScreen() {
  const { t } = useTranslation();
  const { theme, language, setTheme, setLanguage } = usePreferences();

  const themes: Option<ThemePreference>[] = (['system', 'light', 'dark'] as const).map((value) => ({
    value,
    label: t(`settings.theme.${value}`),
  }));
  const languages: Option<LanguagePreference>[] = (['system', 'en', 'es'] as const).map(
    (value) => ({
      value,
      label: t(`settings.languageOption.${value}`),
    }),
  );

  return (
    <Screen title={t('tabs.settings')}>
      <ScrollView>
        <OptionGroup
          title={t('settings.theme.label')}
          options={themes}
          selected={theme}
          onSelect={setTheme}
        />
        <OptionGroup
          title={t('settings.language')}
          options={languages}
          selected={language}
          onSelect={setLanguage}
        />
        <View className="mt-6">
          <TextButton label={t('tagManager.open')} onPress={() => router.push('/tags')} />
          <TextButton label={t('moodHistory.open')} onPress={() => router.push('/mood-history')} />
          <TextButton label={t('trash.open')} onPress={() => router.push('/trash')} />
        </View>
        <AccountSection />
      </ScrollView>
    </Screen>
  );
}
