import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { EntryEditor } from '@/components/entry-editor';
import { EmptyState, Screen } from '@/components/screen';
import { useData } from '@/services/data-provider';
import { loadInlinePhotos } from '@/services/inline-photos';
import { getEntry, type Entry } from '@/storage/entries';

export default function EditEntryScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useData();
  // undefined: loading; null: not found.
  const [loaded, setLoaded] = useState<
    { id: string; entry: Entry | null; photos: Record<string, string> } | undefined
  >();

  useEffect(() => {
    if (!data) return;
    let cancelled = false;
    void (async () => {
      const entry = await getEntry(data.db, id);
      // Display copies must exist before the editor mounts: its first content is fixed.
      const photos = entry
        ? await loadInlinePhotos(data.db, data.userId, entry.contentJson).catch(() => ({}))
        : {};
      if (!cancelled) setLoaded({ id, entry, photos });
    })();
    return () => {
      cancelled = true;
    };
  }, [data, id]);

  if (!data || loaded?.id !== id) return null;
  if (!loaded.entry) {
    return (
      <Screen>
        <EmptyState message={t('editor.notFound')} />
      </Screen>
    );
  }
  return (
    <EntryEditor
      db={data.db}
      syncSoon={data.syncSoon}
      entryId={id}
      initial={loaded.entry}
      inlinePhotos={loaded.photos}
    />
  );
}
