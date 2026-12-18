import type { Attachment, FileApi } from '@journal/data';

import { readLocalFile, saveDownloaded } from '@/storage/attachment-files';
import { getSupabase } from '@/supabase/browser-client';

const BUCKET = 'attachments';

/** File storage for one account. Errors carry only a status, never file content. */
export function supabaseFileApi(userId: string): FileApi {
  return {
    upload: async (storagePath, localName, mimeType) => {
      const file = await readLocalFile(userId, localName);
      if (!file) return { status: 404 };
      const { error } = await getSupabase()
        .storage.from(BUCKET)
        .upload(storagePath, file, { contentType: mimeType, upsert: true });
      return error ? { status: statusOf(error) } : null;
    },
    remove: async (storagePaths) => {
      const { error } = await getSupabase().storage.from(BUCKET).remove(storagePaths);
      return error ? { status: statusOf(error) } : null;
    },
  };
}

function statusOf(error: unknown): number | undefined {
  const status = (error as { status?: unknown; statusCode?: unknown }).status;
  if (typeof status === 'number') return status;
  const code = Number((error as { statusCode?: unknown }).statusCode);
  return Number.isFinite(code) ? code : undefined;
}

/** Downloads a stored file into this browser and returns its local name. */
export async function downloadAttachment(
  userId: string,
  attachment: Pick<Attachment, 'id' | 'storagePath' | 'originalFilename'>,
): Promise<string> {
  const { data, error } = await getSupabase().storage.from(BUCKET).download(attachment.storagePath);
  if (error || !data) throw new Error('download-failed');
  return saveDownloaded(userId, attachment, data);
}
