import type { LanguagePreference } from '@journal/i18n';
import { Check } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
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
      </ScrollView>
    </Screen>
  );
}
