import { router } from 'expo-router';
import { ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/theme-provider';

import { AndroidStatus } from './android-status';
import { GlassBackdrop } from './glass';

type ScreenProps = {
  title?: string;
  children?: ReactNode;
  /** Tab screens sit above the tab bar, which already handles the bottom inset. */
  edges?: Edge[];
};

export function ScreenFrame({
  children,
  edges = ['top', 'left', 'right', 'bottom'],
  paper = false,
}: Pick<ScreenProps, 'edges' | 'children'> & { paper?: boolean }) {
  const { colors } = useTheme();
  const android = Platform.OS === 'android';
  return (
    <SafeAreaView
      edges={android ? edges.filter((edge) => edge !== 'top') : edges}
      className={paper ? 'flex-1 bg-surface' : 'flex-1 bg-background'}
    >
      {paper ? null : <GlassBackdrop />}
      {android ? <AndroidStatus colors={colors} /> : null}
      {children}
    </SafeAreaView>
  );
}

export function Screen({ title, children, edges = ['top', 'left', 'right'] }: ScreenProps) {
  return (
    <ScreenFrame edges={edges}>
      {title ? (
        <Text
          accessibilityRole="header"
          className="px-4 pb-3 pt-5 font-title text-[34px] text-text"
        >
          {title}
        </Text>
      ) : null}
      <View className="flex-1 px-4">{children}</View>
    </ScreenFrame>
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
      <Text accessibilityRole="header" className="font-title text-[30px] text-text">
        {title}
      </Text>
    </View>
  );
}

/** Heads a group inside a screen. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <Text accessibilityRole="header" className="mb-3 mt-6 font-title text-2xl text-text">
      {children}
    </Text>
  );
}

/** A full-width row that opens another screen, separated by a hairline. */
export function LinkRow({
  icon: Icon,
  label,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-16 flex-row items-center gap-3 border-b border-border px-1 py-3 active:bg-secondary"
    >
      <Icon size={23} color={colors.accent} />
      <Text className="flex-1 font-body text-lg text-text">{label}</Text>
      <ChevronRight color={colors.muted} size={20} />
    </Pressable>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <View className="flex-1 items-center justify-center px-8">
      <View className="w-full max-w-[360px]">
        <Text className="text-center font-body text-lg text-muted">{message}</Text>
      </View>
    </View>
  );
}
