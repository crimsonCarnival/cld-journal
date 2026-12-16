import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/theme-provider';

type ScreenProps = {
  title?: string;
  children?: ReactNode;
  /** Tab screens sit above the tab bar, which already handles the bottom inset. */
  edges?: Edge[];
};

export function Screen({ title, children, edges = ['top', 'left', 'right'] }: ScreenProps) {
  return (
    <SafeAreaView edges={edges} className="flex-1 bg-background">
      {title ? (
        <Text
          accessibilityRole="header"
          className="px-4 pb-2 pt-4 text-[28px] font-semibold text-text"
        >
          {title}
        </Text>
      ) : null}
      <View className="flex-1 px-4">{children}</View>
    </SafeAreaView>
  );
}

/** Title row with a back button, for screens pushed on top of the tabs. */
export function BackHeader({ title }: { title: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View className="flex-row items-center px-2 pt-2">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.back')}
        onPress={() => router.back()}
        className="size-12 items-center justify-center rounded-full active:bg-secondary"
      >
        <ChevronLeft color={colors.text} size={26} />
      </Pressable>
      <Text accessibilityRole="header" className="text-[28px] font-semibold text-text">
        {title}
      </Text>
    </View>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <View className="flex-1 items-center justify-center px-8">
      <Text className="text-center text-base text-muted">{message}</Text>
    </View>
  );
}
