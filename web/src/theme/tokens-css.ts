import { colors, FONT_URLS, type ColorTokens } from '@journal/design-tokens';

/** camelCase token → `--color-kebab-case`, the names mobile's Tailwind config uses. */
const varName = (token: string) =>
  `--color-${token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;

const declarations = (tokens: ColorTokens) =>
  Object.entries(tokens)
    .map(([token, value]) => `  ${varName(token)}: ${value};`)
    .join('\n');

/**
 * The design tokens as CSS: color variables for light (`:root`) and dark
 * (`[data-theme="dark"]`), plus the app fonts. A dark system gets the dark
 * colors before any script runs, unless the page is set to light: the theme
 * preference is only known once the account's data has opened. Rendered once into the
 * document head, so hex values stay in @journal/design-tokens only.
 */
export function tokensCss(): string {
  const fonts = Object.entries(FONT_URLS).map(
    ([family, url]) =>
      `@font-face {\n  font-family: ${family};\n  src: url(${url});\n  font-display: swap;\n}`,
  );
  return [
    `:root {\n${declarations(colors.light)}\n}`,
    `[data-theme="dark"] {\n${declarations(colors.dark)}\n}`,
    `@media (prefers-color-scheme: dark) {\n:root:not([data-theme="light"]) {\n${declarations(colors.dark)}\n}\n}`,
    ...fonts,
  ].join('\n');
}
