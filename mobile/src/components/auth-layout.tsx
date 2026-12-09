import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';

import { Screen } from './screen';

/** Scrollable, keyboard-aware column for the signed-out screens. */
export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Screen title={title} edges={['top', 'bottom', 'left', 'right']}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="pt-4 pb-8">
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
