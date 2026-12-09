import { describe, expect, it } from 'vitest';

import { colors, type ColorScheme, type ColorTokens } from './index';

// WCAG 2.x relative luminance and contrast ratio.
function linear(hex: string, offset: number): number {
  const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  return 0.2126 * linear(hex, 1) + 0.7152 * linear(hex, 3) + 0.0722 * linear(hex, 5);
}

function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const backgrounds: (keyof ColorTokens)[] = ['background', 'surface', 'secondary'];

describe.each(['light', 'dark'] as ColorScheme[])('%s theme', (scheme) => {
  const c = colors[scheme];

  it.each(['text', 'muted', 'danger'] as const)('%s meets AA (4.5:1) on every background', (fg) => {
    for (const bg of backgrounds) {
      expect(contrast(c[fg], c[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('onAccent meets AA on accent', () => {
    expect(contrast(c.onAccent, c.accent)).toBeGreaterThanOrEqual(4.5);
  });

  it('borderStrong meets non-text 3:1 on background and surface', () => {
    expect(contrast(c.borderStrong, c.background)).toBeGreaterThanOrEqual(3);
    expect(contrast(c.borderStrong, c.surface)).toBeGreaterThanOrEqual(3);
  });
});

it('documents why the spec muted colors were changed', () => {
  expect(contrast('#64748B', colors.light.secondary)).toBeLessThan(4.5);
  expect(contrast('#94A3B8', colors.dark.secondary)).toBeLessThan(4.5);
});
