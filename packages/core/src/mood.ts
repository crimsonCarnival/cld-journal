// Stable, language-independent identifiers. These strings are stored in the
// database and in exports, so they must never be renamed — only added to.
// Labels live in @journal/i18n under `mood.*` and `emotion.*`.

export const MOOD_LEVELS = [1, 2, 3, 4, 5] as const;
export type MoodLevel = (typeof MOOD_LEVELS)[number];

/** i18n key suffix per level: very_negative … very_positive. */
export const MOOD_KEYS: Record<MoodLevel, string> = {
  1: 'very_negative',
  2: 'negative',
  3: 'neutral',
  4: 'positive',
  5: 'very_positive',
};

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
