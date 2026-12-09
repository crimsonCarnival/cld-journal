import { z } from 'zod';

export const TAG_NAME_MAX_LENGTH = 50;

/** Hex color like #334155. Tags may be uncolored (null). */
export const tagColorSchema = z
  .string()
  .regex(/^#[0-9A-Fa-f]{6}$/)
  .nullable();

/**
 * What the user typed, cleaned for display: trimmed, inner whitespace
 * collapsed, Unicode NFC so visually identical strings are byte-identical.
 * Case and accents are preserved — "Viaje a México" stays as typed.
 */
export function cleanTagName(input: string): string {
  return input.normalize('NFC').trim().replace(/\s+/gu, ' ');
}

export const tagNameSchema = z
  .string()
  .transform(cleanTagName)
  .pipe(z.string().min(1).max(TAG_NAME_MAX_LENGTH));

/**
 * The duplicate-detection key. Two tags with the same normalized name are the
 * same tag for one user (enforced by a unique index on
 * tags(user_id, normalized_name)).
 *
 * IMPORTANT: the database computes this too (public.normalize_tag_name in
 * supabase/migrations). The two implementations must agree, or offline
 * dedupe will disagree with the server and a sync will hit the unique index.
 */
export function normalizeTagName(input: string): string {
  // Accents are preserved on purpose: in Spanish "año" and "ano" are different
  // words. toLowerCase() takes no locale so every device (including ones set
  // to Turkish) produces the same key as the server.
  return cleanTagName(input).toLowerCase();
}
