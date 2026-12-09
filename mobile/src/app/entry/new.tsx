import { router } from 'expo-router';
import { X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { useTheme } from '@/theme/theme-provider';

// Milestone 1 placeholder: proves the full-screen editor route, keyboard
// handling and theming. Nothing is saved — the rich text editor, local
// persistence and autosave arrive in milestones 2–3.
export default function NewEntryScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [text, setText] = useState('');

  return (
    <SafeAreaView className="flex-1 bg-surface">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View className="flex-row justify-end px-2">
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('editor.close')}
            onPress={() => router.back()}
            className="size-12 items-center justify-center rounded-full active:bg-secondary"
          >
            <X color={colors.text} size={24} />
          </Pressable>
        </View>
        <TextInput
          multiline
          autoFocus
          value={text}
          onChangeText={setText}
          placeholder={t('editor.placeholder')}
          placeholderTextColor={colors.muted}
          textAlignVertical="top"
          className="flex-1 px-5 text-lg leading-7 text-text"
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
