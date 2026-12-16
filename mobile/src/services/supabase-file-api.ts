import type { FileApi } from './attachment-sync';
import { localFile } from './attachment-files';
import { supabase } from './supabase';

const BUCKET = 'attachments';

/** File storage for one account. Errors carry only a status, never file content. */
export function supabaseFileApi(userId: string): FileApi {
  return {
    upload: async (storagePath, localName, mimeType) => {
      const file = localFile(userId, localName);
      if (!file.exists) return { status: 404 };
      const bytes = await file.bytes();
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(storagePath, bytes.buffer, { contentType: mimeType, upsert: true });
      return error ? { status: error.status } : null;
    },
    remove: async (storagePaths) => {
      const { error } = await supabase.storage.from(BUCKET).remove(storagePaths);
      return error ? { status: error.status } : null;
    },
  };
}
