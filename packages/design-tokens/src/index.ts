// Single source of truth for visual tokens, shared by mobile (NativeWind /
// React Native styles) and the future web client (Tailwind / CSS variables).
// Values are plain data — no platform imports.

export type ColorScheme = 'light' | 'dark';

export type ColorTokens = {
  /** App background. */
  background: string;
  /** Raised surfaces: sheets, editor page, list rows. */
  surface: string;
  /** Translucent surface and reflective edge for glass panels. */
  glass: string;
  glassEdge: string;
  /** Ambient colors behind glass surfaces. */
  glowBlue: string;
  glowViolet: string;
  /** Subtle fills: chips, pressed states, secondary buttons. */
  secondary: string;
  /** Hairline separators. Decorative only — below 3:1 by design. */
  border: string;
  /** Borders that convey meaning (text inputs, focus rings). WCAG 1.4.11: ≥ 3:1. */
  borderStrong: string;
  /** Secondary text: timestamps, previews, captions. */
  muted: string;
  /** Primary text. */
  text: string;
  /** Primary actions and selected states. */
  accent: string;
  /** Text/icons drawn on top of `accent`. */
  onAccent: string;
  /** Destructive actions and error text. */
  danger: string;
};

export const colors: Record<ColorScheme, ColorTokens> = {
  light: {
    background: '#F8FAFC',
    surface: '#FFFFFF',
    glass: '#FFFFFF91',
    glassEdge: '#FFFFFFE6',
    glowBlue: '#CEE2F8',
    glowViolet: '#E3DAF3',
    secondary: '#F1F5F9',
    border: '#E2E8F0',
    borderStrong: '#64748B',
    // Spec value #64748B is 4.34:1 on `secondary` (fails AA 4.5:1); slate-600 passes everywhere.
    muted: '#475569',
    text: '#0F172A',
    accent: '#443C73',
    onAccent: '#F8FAFC',
    danger: '#B91C1C',
  },
  dark: {
    background: '#0F172A',
    surface: '#1E293B',
    glass: '#162238BC',
    glassEdge: '#BBCFF64D',
    glowBlue: '#263E65',
    glowViolet: '#403453',
    secondary: '#334155',
    border: '#475569',
    borderStrong: '#8091AC',
    // Spec value #94A3B8 is 4.15:1 on `secondary`; slate-300 passes everywhere.
    muted: '#CBD5E1',
    text: '#F8FAFC',
    accent: '#D7C9FF',
    onAccent: '#0F172A',
    danger: '#FCA5A5',
  },
};

/** 4-point scale. Index by step: spacing[4] = 16. */
export const spacing = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  14: 56,
  16: 64,
} as const;

export const radii = {
  sm: 4,
  md: 8,
  lg: 12,
  xl: 20,
  '2xl': 28,
  full: 9999,
} as const;

/** Font sizes in points; line heights ≈ 1.5× for body, tighter for headings. */
export const typography = {
  caption: { fontSize: 13, lineHeight: 18 },
  body: { fontSize: 16, lineHeight: 24 },
  bodyLarge: { fontSize: 18, lineHeight: 28 },
  title: { fontSize: 22, lineHeight: 28 },
  display: { fontSize: 28, lineHeight: 34 },
} as const;

/** User-selectable editor sizes (Settings → Appearance). */
export const editorFontSizes = { small: 16, medium: 18, large: 21 } as const;
export type EditorFontSize = keyof typeof editorFontSizes;

/** Minimum touch target: 44pt (iOS HIG) / 48dp (Material). Use the larger. */
export const minTouchTarget = 48;

export const motion = {
  fast: 150,
  normal: 250,
} as const;

export { FONT_URLS } from './fonts';
