// Stable, language-independent identifiers. These strings are stored in the
// database and in exports, so they must never be renamed — only added to.
// Labels live in @journal/i18n under `mood.*` and `emotion.*`.

export const MOOD_LEVELS = [1, 2, 3, 4, 5] as const;
export type MoodLevel = (typeof MOOD_LEVELS)[number];

/** i18n key suffix per level: very_negative … very_positive. */
// `as const` keeps the literal strings so `t(\`mood.${MOOD_KEYS[level]}\`)` is
// checked against the i18n keys; `satisfies` still requires every level.
export const MOOD_KEYS = {
  1: 'very_negative',
  2: 'negative',
  3: 'neutral',
  4: 'positive',
  5: 'very_positive',
} as const satisfies Record<MoodLevel, string>;

export const EMOTION_KEYS = [
  'happy',
  'calm',
  'grateful',
  'excited',
  'hopeful',
  'sad',
  'anxious',
  'angry',
  'frustrated',
  'lonely',
  'tired',
  'confused',
  'reflective',
] as const;
export type EmotionKey = (typeof EMOTION_KEYS)[number];

export function isEmotionKey(value: string): value is EmotionKey {
  return (EMOTION_KEYS as readonly string[]).includes(value);
}

/**
 * Row id in public.emotions: position in EMOTION_KEYS plus one. Both lists are
 * append-only, so the mapping never changes (pinned by a pgTAP test).
 */
export function emotionIdOf(key: EmotionKey): number {
  return EMOTION_KEYS.indexOf(key) + 1;
}

/** Inverse of emotionIdOf; null for an id this app version does not know. */
export function emotionKeyOf(id: number): EmotionKey | null {
  return EMOTION_KEYS[id - 1] ?? null;
}
