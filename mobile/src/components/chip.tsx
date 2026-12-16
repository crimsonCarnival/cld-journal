import type { ReactNode } from 'react';
import { Pressable, Text } from 'react-native';

type Props = {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** Overrides the visible label for screen readers. */
  accessibilityLabel?: string;
  role?: 'checkbox' | 'radio' | 'button';
  trailing?: ReactNode;
};

/** Selectable pill used for emotions, tags and filters. */
export function Chip({
  label,
  selected,
  onPress,
  accessibilityLabel,
  role = 'checkbox',
  trailing,
}: Props) {
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityState={role === 'button' ? undefined : { checked: selected }}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      className={`min-h-10 flex-row items-center gap-1 rounded-full border px-3 ${
        selected ? 'border-accent bg-accent' : 'border-border'
      }`}
    >
      <Text className={`font-body text-sm ${selected ? 'text-on-accent' : 'text-text'}`}>
        {label}
      </Text>
      {trailing}
    </Pressable>
  );
}
