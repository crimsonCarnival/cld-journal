// DDL of the offline search index (local migration 2) and the SQL that
// rebuilds it. No imports, so schema.ts can include it without a cycle.

const TAGS_OF = `coalesce((SELECT group_concat(t.name, ' ')
    FROM entry_tags et JOIN tags t ON t.id = et.tag_id
   WHERE et.entry_id = e.id AND t.deleted_at IS NULL), '')`;

const EMOTIONS_OF = `coalesce((SELECT group_concat(s.terms, ' ')
    FROM entry_emotions ee JOIN emotion_search_terms s ON s.emotion_id = ee.emotion_id
   WHERE ee.entry_id = e.id), '')`;

/** Rebuilds the index rows of the entries whose ids `ids` (a SQL list or subquery) yields. */
const reindex = (ids: string) => `
  DELETE FROM entries_fts WHERE entry_id IN ${ids};
  INSERT INTO entries_fts (entry_id, title, body, tags, emotions)
  SELECT e.id, coalesce(e.title, ''), e.content_text, ${TAGS_OF}, ${EMOTIONS_OF}
    FROM journal_entries e WHERE e.id IN ${ids};`;

export const REINDEX_ALL = `
  DELETE FROM entries_fts;
  INSERT INTO entries_fts (entry_id, title, body, tags, emotions)
  SELECT e.id, coalesce(e.title, ''), e.content_text, ${TAGS_OF}, ${EMOTIONS_OF}
    FROM journal_entries e;`;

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

  ${REINDEX_ALL}
`;
