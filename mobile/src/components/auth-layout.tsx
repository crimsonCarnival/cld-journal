import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';

import { JournalMark } from './journal-mark';
import { Screen } from './screen';
import { useKeyboardVisible } from './use-keyboard-visible';

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  const compact = useKeyboardVisible();
  return (
    <Screen edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: 'center',
            alignItems: 'center',
            paddingVertical: compact ? 8 : 24,
          }}
        >
          <View className={`w-full max-w-[420px] px-2 ${compact ? 'py-2' : 'pb-4 pt-6'}`}>
            <View className={compact ? 'mb-2 items-center' : 'mb-6 items-center gap-3'}>
              {compact ? null : <JournalMark />}
              <Text
                accessibilityRole="header"
                className={`text-center font-title text-text ${compact ? 'text-2xl' : 'text-[36px]'}`}
              >
                {title}
              </Text>
            </View>
            {children}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
