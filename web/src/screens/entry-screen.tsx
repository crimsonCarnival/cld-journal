'use client';

import { getEntry, type Entry } from '@journal/data';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { EntryEditor } from '@/components/entry-editor';
import { afterPendingSaves } from '@/data/pending-saves';
import { EmptyState, Screen } from '@/components/screen';
import { useData } from '@/data/data-provider';

const NEW_ENTRY_KEY = 'journalNewEntryId';

/**
 * The id of the entry a "new entry" visit writes to, kept in that history
 * entry's state. The URL stays /entry/new, so a remount of the same visit
 * (reload, or taking the journal back from another tab) reopens what was
 * typed instead of a blank page, while a fresh "New entry" gets a fresh id.
 * Next.js merges its own fields into history.state, so ours survives.
 */
function newEntryIdForThisVisit(): string {
  const state = (window.history.state ?? {}) as Record<string, unknown>;
  const kept = state[NEW_ENTRY_KEY];
  if (typeof kept === 'string') return kept;
  const id = crypto.randomUUID();
  window.history.replaceState({ ...state, [NEW_ENTRY_KEY]: id }, '');
  return id;
}

/** Opens an entry (or a new one when `id` is null) in the editor. */
export function EntryScreen({ id }: { id: string | null }) {
  const { t } = useTranslation();
  const data = useData();
  const [newId] = useState<string | null>(() => (id === null ? newEntryIdForThisVisit() : null));
  const entryId = id ?? newId!;
  // undefined: loading; null: not found (for a new entry: not written yet).
  const [entry, setEntry] = useState<Entry | null | undefined>(undefined);

  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    void (async () => {
      await afterPendingSaves().catch(() => undefined);
      const found = await getEntry(data.db, entryId);
      if (!cancelled) setEntry(found);
    })();
    return () => {
      cancelled = true;
    };
  }, [data, entryId]);

  if (!data || entry === undefined) return null;
  if (id !== null && entry === null) {
    return (
      <Screen>
        <EmptyState message={t('editor.notFound')} />
      </Screen>
    );
  }
  return (
    <EntryEditor
      db={data.db}
      userId={data.userId}
      syncSoon={data.syncSoon}
      entryId={entryId}
      initial={entry}
    />
  );
}
