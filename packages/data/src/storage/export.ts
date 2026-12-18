import { emotionKeyOf, sanitizeDoc, type ExportEntry } from '@journal/core';

import type { SqlDb } from './sql';

type EntryRow = {
  id: string;
  title: string | null;
  content_json: string;
  content_text: string | null;
  journal_at: string;
  entry_timezone: string;
  entry_date: string;
  mood: number | null;
  is_favorite: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

/** Every entry on this device, the trash included, with its links and file metadata. */
export async function collectExport(db: SqlDb): Promise<ExportEntry[]> {
  const [entries, tags, emotions, attachments] = await Promise.all([
    db.all<EntryRow>(
      `SELECT id, title, content_json, content_text, journal_at, entry_timezone, entry_date,
              mood, is_favorite, created_at, updated_at, deleted_at
         FROM journal_entries ORDER BY journal_at, id`,
    ),
    db.all<{ entry_id: string; name: string }>(
      `SELECT et.entry_id, t.name FROM entry_tags et JOIN tags t ON t.id = et.tag_id
        WHERE t.deleted_at IS NULL ORDER BY t.normalized_name`,
    ),
    db.all<{ entry_id: string; emotion_id: number }>(
      'SELECT entry_id, emotion_id FROM entry_emotions ORDER BY emotion_id',
    ),
    db.all<{
      id: string;
      entry_id: string;
      original_filename: string;
      mime_type: string;
      size_bytes: number;
      created_at: string;
    }>(
      `SELECT id, entry_id, original_filename, mime_type, size_bytes, created_at
         FROM attachments WHERE deleted_at IS NULL ORDER BY created_at, id`,
    ),
  ]);

  const group = <T extends { entry_id: string }>(rows: T[]) => {
    const map = new Map<string, T[]>();
    for (const row of rows) map.set(row.entry_id, [...(map.get(row.entry_id) ?? []), row]);
    return map;
  };
  const tagsOf = group(tags);
  const emotionsOf = group(emotions);
  const filesOf = group(attachments);

  return entries.map((e) => {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(e.content_json);
    } catch {
      // Corrupt local JSON exports as an empty document; content_text still has the words.
    }
    return {
      id: e.id,
      title: e.title,
      contentJson: sanitizeDoc(parsed).doc,
      contentText: e.content_text ?? '',
      journalAt: e.journal_at,
      entryTimezone: e.entry_timezone,
      entryDate: e.entry_date,
      mood: e.mood,
      isFavorite: e.is_favorite === 1,
      createdAt: e.created_at,
      updatedAt: e.updated_at,
      deletedAt: e.deleted_at,
      tags: (tagsOf.get(e.id) ?? []).map((t) => t.name),
      emotions: (emotionsOf.get(e.id) ?? [])
        .map((r) => emotionKeyOf(r.emotion_id))
        .filter((k): k is NonNullable<typeof k> => k !== null),
      attachments: (filesOf.get(e.id) ?? []).map((a) => ({
        id: a.id,
        originalFilename: a.original_filename,
        mimeType: a.mime_type,
        sizeBytes: a.size_bytes,
        createdAt: a.created_at,
      })),
    };
  });
}
