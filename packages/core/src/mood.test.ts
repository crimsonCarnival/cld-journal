import { describe, expect, it } from 'vitest';

import { EMOTION_KEYS, emotionIdOf, emotionKeyOf } from './mood';

describe('emotion ids', () => {
  it('maps keys to the public.emotions ids and back', () => {
    expect(emotionIdOf('happy')).toBe(1);
    expect(emotionIdOf('reflective')).toBe(13);
    for (const key of EMOTION_KEYS) expect(emotionKeyOf(emotionIdOf(key))).toBe(key);
  });

  it('returns null for ids added by a newer app version', () => {
    expect(emotionKeyOf(99)).toBeNull();
    expect(emotionKeyOf(0)).toBeNull();
  });
});
