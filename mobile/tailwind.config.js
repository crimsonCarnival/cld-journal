// Colors are CSS variables, set at runtime from @journal/design-tokens in
// src/theme/theme-provider.tsx. That keeps hex values in one place and lets
// the user override light/dark independently of the OS setting.
const { spacing, radii } = require('@journal/design-tokens');
const { platformSelect } = require('nativewind/theme');

const colorNames = [
  'background',
  'surface',
  'secondary',
  'border',
  'border-strong',
  'muted',
  'text',
  'accent',
  'on-accent',
  'danger',
];

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  // Themes switch via CSS variables (ThemeProvider), not `dark:` variants.
  // 'class' stops NativeWind on web from fighting the OS media query.
  darkMode: 'class',
  theme: {
    colors: {
      transparent: 'transparent',
      ...Object.fromEntries(colorNames.map((name) => [name, `var(--color-${name})`])),
    },
    spacing: Object.fromEntries(Object.entries(spacing).map(([k, v]) => [k, `${v}px`])),
    borderRadius: {
      none: '0px',
      ...Object.fromEntries(Object.entries(radii).map(([k, v]) => [k, `${v}px`])),
    },
    extend: {
      // What the user wrote (and dates) is set in the device's own serif.
      fontFamily: {
        serif: [platformSelect({ ios: 'Georgia', android: 'serif', default: 'Georgia' })],
      },
    },
  },
  plugins: [],
};
