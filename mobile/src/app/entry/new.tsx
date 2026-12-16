import { randomUUID } from 'expo-crypto';
import { useState } from 'react';

import { EntryEditor } from '@/components/entry-editor';
import { useData } from '@/services/data-provider';

export default function NewEntryScreen() {
  const data = useData();
  // Generated on the device so the entry can be created and edited offline.
  const [id] = useState(() => randomUUID());

  if (!data) return null;
  return <EntryEditor db={data.db} syncSoon={data.syncSoon} entryId={id} initial={null} />;
}
