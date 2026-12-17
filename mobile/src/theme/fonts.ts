import { FONT_URLS } from '@journal/design-tokens';

export { FONT_URLS };

/** TenTap's WebView has its own font registry, so it needs its own rules. */
export const editorFontCss = Object.entries(FONT_URLS)
  .map(([family, url]) => `@font-face{font-family:${family};src:url(${url});font-display:swap}`)
  .join('\n');
