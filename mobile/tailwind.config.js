// Colors are CSS variables, set at runtime from @journal/design-tokens in
// src/theme/theme-provider.tsx. That keeps hex values in one place and lets
// the user override light/dark independently of the OS setting.
const { spacing, radii } = require('@journal/design-tokens');

const colorNames = [
  'background',
  'surface',
  'glass',
  'glass-edge',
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
      fontFamily: {
        title: ['Kirsty'],
        body: ['SourceSerif'],
        label: ['Hapna'],
      },
    },
  },
  plugins: [],
};
