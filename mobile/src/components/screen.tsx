import { router } from 'expo-router';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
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
          className="px-4 pb-2 pt-4 font-serif text-[30px] text-text"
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
      <Text accessibilityRole="header" className="font-serif text-[30px] text-text">
        {title}
      </Text>
    </View>
  );
}

/** Heads a group inside a screen. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" className="mb-2 mt-8 font-serif text-xl text-text">
      {children}
    </Text>
  );
}

/** A full-width row that opens another screen, separated by a hairline. */
export function LinkRow({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-14 flex-row items-center justify-between border-b border-border active:bg-secondary"
    >
      <Text className="text-base text-text">{label}</Text>
      <ChevronRight color={colors.muted} size={20} />
    </Pressable>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <View className="flex-1 items-center justify-center px-8">
      <Text className="text-center font-serif text-lg text-muted">{message}</Text>
    </View>
  );
}
