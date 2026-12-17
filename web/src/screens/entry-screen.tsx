'use client';

import { getEntry, type Entry } from '@journal/data';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { afterPendingSaves, EntryEditor } from '@/components/entry-editor';
import { EmptyState, Screen } from '@/components/screen';
import { useData } from '@/data/data-provider';

/** Opens an entry (or a new one when `id` is null) in the editor. */
export function EntryScreen({ id }: { id: string | null }) {
  const { t } = useTranslation();
  const data = useData();
  const [newId] = useState(() => crypto.randomUUID());
  const entryId = id ?? newId;
  // undefined: loading; null: not found.
  const [entry, setEntry] = useState<Entry | null | undefined>(id === null ? null : undefined);

  useEffect(() => {
    if (!data || id === null) return;
    let cancelled = false;
    void (async () => {
      await afterPendingSaves().catch(() => undefined);
      const found = await getEntry(data.db, id);
      if (!cancelled) setEntry(found);
    })();
    return () => {
      cancelled = true;
    };
  }, [data, id]);

  if (!data || entry === undefined) return null;
  if (id !== null && entry === null) {
    return (
      <Screen>
        <EmptyState message={t('editor.notFound')} />
      </Screen>
    );
  }
  return <EntryEditor db={data.db} syncSoon={data.syncSoon} entryId={entryId} initial={entry} />;
}
