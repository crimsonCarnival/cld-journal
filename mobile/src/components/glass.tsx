import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/theme/theme-provider';

/** Ambient color stays fixed while the content scrolls over it. */
export function GlassBackdrop() {
  const { colors } = useTheme();
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const blue = `glass-blue-${id}`;
  const violet = `glass-violet-${id}`;

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={blue} cx="8%" cy="16%" rx="86%" ry="61%">
            <Stop offset="0%" stopColor={colors.glowBlue} />
            <Stop offset="100%" stopColor={colors.glowBlue} stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id={violet} cx="98%" cy="56%" rx="78%" ry="44%">
            <Stop offset="0%" stopColor={colors.glowViolet} />
            <Stop offset="100%" stopColor={colors.glowViolet} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${blue})`} />
        <Rect width="100%" height="100%" fill={`url(#${violet})`} />
      </Svg>
    </View>
  );
}
