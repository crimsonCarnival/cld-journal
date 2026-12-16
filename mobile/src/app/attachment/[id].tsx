import { useLocalSearchParams } from 'expo-router';

import { PhotoViewer } from '@/components/photo-viewer';
import { useData } from '@/services/data-provider';

/** Full-screen photo of an entry (ADR 0002 viewer design). */
export default function AttachmentScreen() {
  const { id, entryId } = useLocalSearchParams<{ id: string; entryId: string }>();
  const data = useData();
  if (!data || !id || !entryId) return null;
  return (
    <PhotoViewer
      db={data.db}
      userId={data.userId}
      syncSoon={data.syncSoon}
      entryId={entryId}
      startId={id}
    />
  );
}
