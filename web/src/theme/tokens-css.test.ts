import { colors, FONT_URLS } from '@journal/design-tokens';
import { describe, expect, it } from 'vitest';

import { tokensCss } from './tokens-css';

/** The text between `selector {` and the matching `}`. */
function block(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf('}', start));
}

describe('tokensCss', () => {
  it('declares the light colors on :root', () => {
    expect(block(tokensCss(), ':root')).toContain(
      `--color-background: ${colors.light.background};`,
    );
  });

  it('declares the dark colors on [data-theme="dark"]', () => {
    const dark = block(tokensCss(), '[data-theme="dark"]');
    expect(dark).toContain(`--color-background: ${colors.dark.background};`);
    expect(dark).toContain(`--color-glass-edge: ${colors.dark.glassEdge};`);
  });

  it('uses the dark colors at first paint when the system is dark and no light theme is set', () => {
    const css = tokensCss();
    const media = css.indexOf('@media (prefers-color-scheme: dark)');
    expect(media).toBeGreaterThanOrEqual(0);
    const dark = block(css.slice(media), ':root:not([data-theme="light"])');
    expect(dark).toContain(`--color-background: ${colors.dark.background};`);
  });

  it('declares every color token once per block (light, dark, system dark)', () => {
    const count = tokensCss().match(/--color-/g)?.length;
    expect(count).toBe(3 * Object.keys(colors.light).length);
  });

  it('loads the app fonts from their URLs', () => {
    const css = tokensCss();
    expect(css).toContain('font-family: Kirsty;');
    expect(css).toContain(`src: url(${FONT_URLS.Kirsty});`);
    expect(css).toContain('font-display: swap;');
  });
});
