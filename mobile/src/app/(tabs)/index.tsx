import { router } from 'expo-router';
import { PenLine } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { Screen } from '@/components/screen';
import { useTheme } from '@/theme/theme-provider';

export default function HomeScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const today = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'full' }).format(new Date());

  return (
    <Screen>
      <Text className="pt-6 text-sm capitalize text-muted">{today}</Text>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/entry/new')}
        className="mt-4 min-h-12 flex-row items-center justify-center gap-2 rounded-lg bg-accent px-4 active:opacity-80"
      >
        <PenLine color={colors.onAccent} size={20} />
        <Text className="text-base font-medium text-on-accent">{t('home.newEntry')}</Text>
      </Pressable>

      <View className="mt-8">
        <Text accessibilityRole="header" className="text-lg font-semibold text-text">
          {t('home.today')}
        </Text>
        <Text className="mt-2 text-base text-muted">{t('home.emptyToday')}</Text>
      </View>

      <View className="mt-8">
        <Text accessibilityRole="header" className="text-lg font-semibold text-text">
          {t('home.recent')}
        </Text>
        <Text className="mt-2 text-base text-muted">{t('home.emptyRecent')}</Text>
      </View>
    </Screen>
  );
}
