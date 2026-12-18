import type { EditorFontSize } from '@journal/design-tokens';
import type { LanguagePreference } from '@journal/i18n';

import { enqueue } from './outbox';
import { rowKey } from './schema';
import type { SqlDb } from './sql';

export type ThemePreference = 'system' | 'light' | 'dark';

export type Preferences = {
  theme: ThemePreference;
  language: LanguagePreference;
  editorFontSize: EditorFontSize;
};

export const DEFAULT_PREFERENCES: Preferences = {
  theme: 'system',
  language: 'system',
  editorFontSize: 'medium',
};

type Row = { theme: string; language: string; editor_font_size: string };

const THEMES = ['system', 'light', 'dark'] as const;
const LANGUAGES = ['system', 'en', 'es'] as const;
const FONT_SIZES = ['small', 'medium', 'large'] as const;

// Values come from the server too, so unknown ones (a newer app version) fall
// back to the default instead of crashing this one.
const pick = <T extends string>(allowed: readonly T[], value: string, fallback: T): T =>
  (allowed as readonly string[]).includes(value) ? (value as T) : fallback;

export async function readPreferences(db: SqlDb, userId: string): Promise<Preferences> {
  const row = await db.first<Row>(
    'SELECT theme, language, editor_font_size FROM user_preferences WHERE user_id = ?',
    [userId],
  );
  if (!row) return DEFAULT_PREFERENCES;
  return {
    theme: pick(THEMES, row.theme, DEFAULT_PREFERENCES.theme),
    language: pick(LANGUAGES, row.language, DEFAULT_PREFERENCES.language),
    editorFontSize: pick(FONT_SIZES, row.editor_font_size, DEFAULT_PREFERENCES.editorFontSize),
  };
}

const COLUMN: Record<keyof Preferences, string> = {
  theme: 'theme',
  language: 'language',
  editorFontSize: 'editor_font_size',
};

/** Saves locally and queues the change for the server, atomically. */
export async function writePreferences(
  db: SqlDb,
  userId: string,
  patch: Partial<Preferences>,
): Promise<void> {
  const entries = Object.entries(patch) as [keyof Preferences, string][];
  if (entries.length === 0) return;
  const serverPatch = Object.fromEntries(entries.map(([k, v]) => [COLUMN[k], v]));
  const now = new Date().toISOString();

  await db.transaction(async (tx) => {
    // The server row always exists (created with the account); locally it may
    // not have been pulled yet.
    await tx.run(
      `INSERT INTO user_preferences (user_id, created_at, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (user_id) DO NOTHING`,
      [userId, now, now],
    );
    for (const [key, value] of entries) {
      await tx.run(
        `UPDATE user_preferences SET ${COLUMN[key]} = ?, updated_at = ? WHERE user_id = ?`,
        [value, now, userId],
      );
    }
    await enqueue(tx, 'user_preferences', rowKey('user_preferences', { user_id: userId }), {
      kind: 'update',
      baseRevision: null,
      patch: serverPatch,
    });
  });
}
