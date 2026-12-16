// DDL of the offline search index (local migrations 2 and 3) and the SQL that
// rebuilds it. No imports, so schema.ts can include it without a cycle.
//
// Migration 2 must keep producing exactly the SQL it shipped with, so the SQL
// is built per schema version: 3 adds the `files` column.

const TAGS_OF = `coalesce((SELECT group_concat(t.name, ' ')
    FROM entry_tags et JOIN tags t ON t.id = et.tag_id
   WHERE et.entry_id = e.id AND t.deleted_at IS NULL), '')`;

const EMOTIONS_OF = `coalesce((SELECT group_concat(s.terms, ' ')
    FROM entry_emotions ee JOIN emotion_search_terms s ON s.emotion_id = ee.emotion_id
   WHERE ee.entry_id = e.id), '')`;

const FILES_OF = `coalesce((SELECT group_concat(a.original_filename, ' ')
    FROM attachments a WHERE a.entry_id = e.id AND a.deleted_at IS NULL), '')`;

type Version = 2 | 3;

const columns = (v: Version) =>
  v === 2 ? 'title, body, tags, emotions' : 'title, body, tags, emotions, files';
const values = (v: Version) =>
  `coalesce(e.title, ''), e.content_text, ${TAGS_OF}, ${EMOTIONS_OF}` +
  (v === 2 ? '' : `, ${FILES_OF}`);

/** Rebuilds the index rows of the entries whose ids `ids` (a SQL list or subquery) yields. */
const reindexFor = (v: Version) => (ids: string) => `
  DELETE FROM entries_fts WHERE entry_id IN ${ids};
  INSERT INTO entries_fts (entry_id, ${columns(v)})
  SELECT e.id, ${values(v)}
    FROM journal_entries e WHERE e.id IN ${ids};`;

const reindexAll = (v: Version) => `
  DELETE FROM entries_fts;
  INSERT INTO entries_fts (entry_id, ${columns(v)})
  SELECT e.id, ${values(v)}
    FROM journal_entries e;`;

/** Rebuilds the whole index (current schema). */
export const REINDEX_ALL = reindexAll(3);

const triggers = (v: Version) => {
  const reindex = reindexFor(v);
  return `
  CREATE TRIGGER entries_fts_entry_insert AFTER INSERT ON journal_entries BEGIN
    ${reindex('(NEW.id)')}
  END;
  CREATE TRIGGER entries_fts_entry_update AFTER UPDATE OF title, content_text ON journal_entries BEGIN
    ${reindex('(NEW.id)')}
  END;
  CREATE TRIGGER entries_fts_entry_delete AFTER DELETE ON journal_entries BEGIN
    DELETE FROM entries_fts WHERE entry_id = OLD.id;
  END;

  CREATE TRIGGER entries_fts_tag_link_insert AFTER INSERT ON entry_tags BEGIN
    ${reindex('(NEW.entry_id)')}
  END;
  CREATE TRIGGER entries_fts_tag_link_delete AFTER DELETE ON entry_tags BEGIN
    ${reindex('(OLD.entry_id)')}
  END;
  CREATE TRIGGER entries_fts_tag_update AFTER UPDATE OF name, deleted_at ON tags BEGIN
    ${reindex('(SELECT entry_id FROM entry_tags WHERE tag_id = NEW.id)')}
  END;

  CREATE TRIGGER entries_fts_emotion_insert AFTER INSERT ON entry_emotions BEGIN
    ${reindex('(NEW.entry_id)')}
  END;
  CREATE TRIGGER entries_fts_emotion_delete AFTER DELETE ON entry_emotions BEGIN
    ${reindex('(OLD.entry_id)')}
  END;
`;
};

/** Local schema migration 2. */
export const SEARCH_MIGRATION = `
  -- Searchable words for each emotion, in every app language (filled by
  -- syncEmotionTerms), so "feliz" and "happy" find the same entries.
  CREATE TABLE emotion_search_terms (
    emotion_id INTEGER PRIMARY KEY,
    terms TEXT NOT NULL
  );

  -- remove_diacritics 2: "leon" finds "León" and "cafe" finds "café".
  CREATE VIRTUAL TABLE entries_fts USING fts5(
    entry_id UNINDEXED, title, body, tags, emotions,
    tokenize = 'unicode61 remove_diacritics 2'
  );
${triggers(2)}
  ${reindexAll(2)}
`;

const FTS_TRIGGERS = [
  'entries_fts_entry_insert',
  'entries_fts_entry_update',
  'entries_fts_entry_delete',
  'entries_fts_tag_link_insert',
  'entries_fts_tag_link_delete',
  'entries_fts_tag_update',
  'entries_fts_emotion_insert',
  'entries_fts_emotion_delete',
];

/** Local schema migration 3 (M5): attachment upload state and searchable file names. */
export const ATTACHMENTS_MIGRATION = `
  -- Device-only state of an attachment's bytes. Never synced. No row means the
  -- file is on the server (added on another device, or uploaded long ago).
  CREATE TABLE attachment_files (
    attachment_id TEXT PRIMARY KEY,
    local_name TEXT,
    upload_state TEXT NOT NULL CHECK (upload_state IN ('pending', 'uploaded')),
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at INTEGER NOT NULL DEFAULT 0,
    -- 'retry' | 'rejected', never server text.
    last_error TEXT
  );

  -- Storage objects to delete once the server can be reached.
  CREATE TABLE storage_deletions (
    storage_path TEXT PRIMARY KEY,
    attempts INTEGER NOT NULL DEFAULT 0,
    next_attempt_at INTEGER NOT NULL DEFAULT 0
  );

  ${FTS_TRIGGERS.map((name) => `DROP TRIGGER ${name};`).join('\n  ')}
  DROP TABLE entries_fts;
  CREATE VIRTUAL TABLE entries_fts USING fts5(
    entry_id UNINDEXED, title, body, tags, emotions, files,
    tokenize = 'unicode61 remove_diacritics 2'
  );
  ${triggers(3)}
  CREATE TRIGGER entries_fts_attachment_insert AFTER INSERT ON attachments BEGIN
    ${reindexFor(3)('(NEW.entry_id)')}
  END;
  CREATE TRIGGER entries_fts_attachment_update AFTER UPDATE OF original_filename, deleted_at, entry_id ON attachments BEGIN
    ${reindexFor(3)('(NEW.entry_id, OLD.entry_id)')}
  END;
  CREATE TRIGGER entries_fts_attachment_delete AFTER DELETE ON attachments BEGIN
    ${reindexFor(3)('(OLD.entry_id)')}
  END;
  ${reindexAll(3)}
`;
