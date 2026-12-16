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

const channels = [0, 1, 2] as const;

function rgb(hex: string): [number, number, number] {
  const channel = (offset: number) => parseInt(hex.slice(offset, offset + 2), 16);
  return [channel(1), channel(3), channel(5)];
}

function hex(channels: readonly number[]): string {
  return (
    '#' + channels.map((channel) => Math.round(channel).toString(16).padStart(2, '0')).join('')
  );
}

describe.each(['light', 'dark'] as ColorScheme[])('%s theme', (scheme) => {
  const c = colors[scheme];

  it.each(['text', 'muted', 'danger'] as const)('%s meets AA (4.5:1) on every background', (fg) => {
    for (const bg of backgrounds) {
      expect(contrast(c[fg], c[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps text legible over ambient colors and translucent glass', () => {
    // Each gradient layer blends between the colors below. Taking each
    // channel's worst value also covers mixtures between gradient stops.
    const stops = [c.background, c.glowBlue, c.glowViolet].map(rgb);
    const extreme = scheme === 'light' ? Math.min : Math.max;
    const worstChannel = (index: (typeof channels)[number]) =>
      extreme(...stops.map((color) => color[index]));
    const backdrop = [worstChannel(0), worstChannel(1), worstChannel(2)] as const;
    const alpha = parseInt(c.glass.slice(7, 9), 16) / 255;
    const glass = rgb(c.glass);
    const panel = channels.map((index) => glass[index] * alpha + backdrop[index] * (1 - alpha));

    for (const foreground of [c.text, c.muted, c.danger]) {
      expect(contrast(foreground, hex(backdrop))).toBeGreaterThanOrEqual(4.5);
      expect(contrast(foreground, hex(panel))).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(c.borderStrong, hex(panel))).toBeGreaterThanOrEqual(3);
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
