import { ArrowRight, LockKeyhole, Mail } from 'lucide-react-native';
import { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { useTheme } from '@/theme/theme-provider';

type TextFieldProps = TextInputProps & { label: string; error?: string; hint?: string };

export function TextField({ label, error, hint, ...input }: TextFieldProps) {
  const { colors } = useTheme();
  const [focused, setFocused] = useState(false);
  const Icon = input.secureTextEntry ? LockKeyhole : Mail;
  return (
    <View className="mb-4">
      <Text className="font-body mb-2 text-base text-text">{label}</Text>
      <View
        className={`min-h-[52px] flex-row items-center gap-3 rounded-lg bg-surface px-4 ${focused ? 'border-2' : 'border'} ${error ? 'border-danger' : focused ? 'border-accent' : 'border-border-strong'}`}
      >
        <Icon color={focused ? colors.accent : colors.muted} size={18} />
        <TextInput
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          placeholderTextColor={colors.muted}
          className="font-body min-h-12 flex-1 text-base text-text"
          {...input}
          onFocus={(event) => {
            setFocused(true);
            input.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            input.onBlur?.(event);
          }}
        />
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" className="font-body mt-1 text-sm text-danger">
          {error}
        </Text>
      ) : hint ? (
        <Text className="font-body mt-1 text-sm text-muted">{hint}</Text>
      ) : null}
    </View>
  );
}

export function PrimaryButton({
  label,
  onPress,
  loading = false,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ busy: loading, disabled: loading }}
      disabled={loading}
      onPress={onPress}
      className="mt-2 min-h-[54px] flex-row items-center justify-center gap-3 rounded-full bg-accent px-4 active:opacity-80"
    >
      {loading ? (
        <ActivityIndicator color={colors.onAccent} />
      ) : (
        <>
          <Text className="shrink text-center font-label text-lg text-on-accent">{label}</Text>
          <ArrowRight color={colors.onAccent} size={20} />
        </>
      )}
    </Pressable>
  );
}

export function TextButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="min-h-12 items-center justify-center px-4 active:opacity-60"
    >
      <Text className="text-center font-label text-base text-accent">{label}</Text>
    </Pressable>
  );
}

/** Form-level error (e.g. wrong password). Announced by screen readers when it appears. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <Text
      accessibilityRole="alert"
      accessibilityLiveRegion="assertive"
      className="font-body mb-4 rounded-lg border border-danger px-3 py-2 text-base text-danger"
    >
      {message}
    </Text>
  );
}
