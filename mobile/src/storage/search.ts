// Offline full-text search over the local cache (spec §14), with SQLite FTS5.
//
// entries_fts holds one row per entry: title, plain text, tag names and
// emotion labels. Triggers keep it current for every write path, including
// rows that arrive from sync, so no repository can forget to reindex.
// Trashed entries stay indexed and are filtered out at query time, so
// restoring one needs no reindex.
import { EMOTION_KEYS, emotionIdOf } from '@journal/core';
import { resources, SUPPORTED_LANGUAGES } from '@journal/i18n';

import {
  filterSql,
  SUMMARY_COLUMNS_E,
  toSummary,
  type EntryFilter,
  type EntrySummary,
  type SummaryRow,
} from './entries';
import { REINDEX_ALL } from './search-schema';
import type { SqlDb } from './sql';

/**
 * Makes emotion_search_terms match the labels this app version ships, and
 * reindexes everything if they changed (new translation, new emotion).
 * Cheap when nothing changed: 13 small rows compared.
 */
export async function syncEmotionTerms(db: SqlDb): Promise<void> {
  const wanted = EMOTION_KEYS.map((key) => ({
    id: emotionIdOf(key),
    terms: [
      ...new Set(SUPPORTED_LANGUAGES.map((lang) => resources[lang].translation.emotion[key])),
    ].join(' '),
  }));
  const current = new Map(
    (
      await db.all<{ emotion_id: number; terms: string }>(
        'SELECT emotion_id, terms FROM emotion_search_terms',
      )
    ).map((row) => [row.emotion_id, row.terms]),
  );
  if (wanted.every((w) => current.get(w.id) === w.terms) && current.size === wanted.length) return;

  await db.transaction(async (tx) => {
    await tx.run('DELETE FROM emotion_search_terms');
    for (const { id, terms } of wanted) {
      await tx.run('INSERT INTO emotion_search_terms (emotion_id, terms) VALUES (?, ?)', [
        id,
        terms,
      ]);
    }
    await tx.exec(REINDEX_ALL);
  });
}

/**
 * Turns what the user typed into an FTS5 query: every word must appear, each
 * as a prefix ("viaj" finds "viaje"). Words are quoted, so FTS5 operators
 * typed by the user (AND, NEAR, *, column filters) are plain text and can
 * never make the query invalid. Returns null when nothing is searchable.
 */
export function toMatchQuery(input: string): string | null {
  const words = input
    .normalize('NFC')
    .split(/\s+/u)
    // Drop what has no letter or digit: quoting "-" would match nothing.
    .filter((word) => /[\p{L}\p{N}]/u.test(word))
    .map((word) => `"${word.replace(/"/g, '""')}"*`);
  return words.length > 0 ? words.join(' ') : null;
}

/**
 * Entries matching `text`, best first: a hit in the title weighs most, then
 * tags, emotions and body. Trashed entries are excluded.
 */
export async function searchEntries(
  db: SqlDb,
  text: string,
  filter: EntryFilter = {},
  limit = 50,
): Promise<EntrySummary[]> {
  const match = toMatchQuery(text);
  if (!match) return [];
  const filters = filterSql(filter);
  const rows = await db.all<SummaryRow>(
    `SELECT ${SUMMARY_COLUMNS_E}
       FROM entries_fts f JOIN journal_entries e ON e.id = f.entry_id
      WHERE entries_fts MATCH ? AND e.deleted_at IS NULL
        ${filters.where.map((w) => `AND ${w}`).join(' ')}
      -- bm25 weights by column: entry_id, title, body, tags, emotions, files.
      ORDER BY bm25(entries_fts, 0, 8, 1, 4, 2, 2), e.journal_at DESC
      LIMIT ?`,
    [match, ...filters.params, limit],
  );
  return rows.map(toSummary);
}
