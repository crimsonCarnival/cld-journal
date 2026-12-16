import { z } from 'zod';

import { isValidTimeZone } from './dates';
import { EMOTION_KEYS, MOOD_LEVELS } from './mood';

/**
 * The newest rich-text JSON shape this client understands. Each document is
 * stored with the lowest version that can hold it (`contentSchemaVersionOf`);
 * a client opens documents above this version read-only (ADR 0002).
 */
export const CONTENT_SCHEMA_VERSION = 2;

export const ENTRY_TITLE_MAX_LENGTH = 200;

/**
 * Tiptap/ProseMirror document. Only the outer shape is checked here; node
 * types and marks are validated/sanitized by the editor adapter (milestone 3),
 * because that list depends on the chosen editor extensions.
 */
export const richTextDocSchema = z.object({
  type: z.literal('doc'),
  content: z.array(z.record(z.string(), z.unknown())).optional(),
});
export type RichTextDoc = z.infer<typeof richTextDocSchema>;

export const EMPTY_DOC: RichTextDoc = { type: 'doc', content: [{ type: 'paragraph' }] };

/** Fields the user edits. Server-controlled fields (revision, timestamps) are excluded. */
export const entryDraftSchema = z.object({
  id: z.uuid(),
  title: z.string().trim().max(ENTRY_TITLE_MAX_LENGTH).nullable(),
  contentJson: richTextDocSchema,
  journalAt: z.iso.datetime({ offset: true }),
  entryTimezone: z.string().refine(isValidTimeZone, { message: 'invalid_timezone' }),
  mood: z.literal(MOOD_LEVELS).nullable(),
  emotions: z.array(z.enum(EMOTION_KEYS)).max(EMOTION_KEYS.length),
  isFavorite: z.boolean(),
});
export type EntryDraft = z.infer<typeof entryDraftSchema>;
