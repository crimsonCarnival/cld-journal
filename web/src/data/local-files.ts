import { isImageType } from '@journal/core';
import { getAttachment, setLocalName, type Attachment, type SqlDb } from '@journal/data';

import { readLocalFile } from '@/storage/attachment-files';

import { downloadAttachment } from './supabase-file-api';

/**
 * Local copies of an entry's files as object URLs (blob:), the only kind of
 * image source the page shows: nothing is ever loaded from a remote URL.
 * A file another device added is downloaded once, on first use. Call
 * dispose() when the entry closes so the URLs are freed.
 */
export class LocalFiles {
  private urls = new Map<string, string>();
  private loading = new Map<string, Promise<string | null>>();
  private disposed = false;

  constructor(
    private readonly db: SqlDb,
    private readonly userId: string,
  ) {}

  /** The file's bytes, downloading them first if this browser lacks them. */
  async file(item: Attachment): Promise<File | null> {
    if (item.localName) {
      const local = await readLocalFile(this.userId, item.localName);
      if (local) return local;
    }
    // Not uploaded yet means it was added here; if its copy is gone, it is gone.
    if (item.uploadState !== 'uploaded') return null;
    const name = await downloadAttachment(this.userId, item);
    await setLocalName(this.db, item.id, name);
    return readLocalFile(this.userId, name);
  }

  /** An object URL for a photo, or null when it cannot be shown (yet). */
  photoUrl(id: string): Promise<string | null> {
    const ready = this.urls.get(id);
    if (ready) return Promise.resolve(ready);
    let pending = this.loading.get(id);
    if (!pending) {
      pending = this.load(id).finally(() => this.loading.delete(id));
      this.loading.set(id, pending);
    }
    return pending;
  }

  /** Forgets a removed file's URL. */
  forget(id: string): void {
    const url = this.urls.get(id);
    if (url) URL.revokeObjectURL(url);
    this.urls.delete(id);
  }

  dispose(): void {
    this.disposed = true;
    for (const url of this.urls.values()) URL.revokeObjectURL(url);
    this.urls.clear();
  }

  private async load(id: string): Promise<string | null> {
    try {
      const item = await getAttachment(this.db, id);
      if (!item || !isImageType(item.mimeType)) return null;
      const file = await this.file(item);
      if (!file || this.disposed) return null;
      const url = URL.createObjectURL(file);
      this.urls.set(id, url);
      return url;
    } catch {
      return null; // offline or not stored yet: the caller shows a placeholder
    }
  }
}

/** Hands a file to the browser's download, under its original name. */
export function saveToComputer(file: Blob, filename: string): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
