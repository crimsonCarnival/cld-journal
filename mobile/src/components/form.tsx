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
  return (
    <View className="mb-4">
      <Text className="mb-1 text-sm font-medium text-text">{label}</Text>
      <TextInput
        accessibilityLabel={label}
        accessibilityHint={error ?? hint}
        placeholderTextColor={colors.muted}
        className={`min-h-12 rounded-lg border bg-surface px-3 text-base text-text ${
          error ? 'border-danger' : 'border-border-strong'
        }`}
        {...input}
      />
      {error ? (
        <Text accessibilityLiveRegion="polite" className="mt-1 text-sm text-danger">
          {error}
        </Text>
      ) : hint ? (
        <Text className="mt-1 text-sm text-muted">{hint}</Text>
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
      className="min-h-12 items-center justify-center rounded-lg bg-accent px-4 active:opacity-80"
    >
      {loading ? (
        <ActivityIndicator color={colors.onAccent} />
      ) : (
        <Text className="text-base font-semibold text-on-accent">{label}</Text>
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
      <Text className="text-base text-accent">{label}</Text>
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
      className="mb-4 rounded-lg border border-danger px-3 py-2 text-base text-danger"
    >
      {message}
    </Text>
  );
}
