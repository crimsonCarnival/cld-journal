import type { ReactNode } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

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

export function EmptyState({ message }: { message: string }) {
  return (
    <View className="flex-1 items-center justify-center px-8">
      <Text className="text-center text-base text-muted">{message}</Text>
    </View>
  );
}
