'use client';

import { ATTACHMENT_MIME_TYPES, isImageType } from '@journal/core';
import {
  addAttachment,
  listAttachments,
  removeAttachment,
  retryUpload,
  useSyncStatus,
  type Attachment,
  type SqlDb,
} from '@journal/data';
import {
  Download,
  FileText,
  Image as PhotoIcon,
  Paperclip,
  Pilcrow,
  Trash2,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { saveToComputer, type LocalFiles } from '@/data/local-files';
import { deleteLocalFiles, importFile } from '@/storage/attachment-files';

import { glassPanel } from './glass';

/** What the pickers offer. HEIC is left out: browsers cannot convert it. */
const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,image/gif';
const FILE_ACCEPT = [
  ...ATTACHMENT_MIME_TYPES.filter((type) => !type.includes('hei')),
  '.md',
  '.markdown',
  '.txt',
].join(',');

export type AddKind = 'inlinePhoto' | 'photo' | 'file';

type Options = {
  db: SqlDb;
  userId: string;
  entryId: string;
  files: LocalFiles;
  /** Runs the write once the entry exists (creating it first if needed), then syncs. */
  withEntry: (write: () => Promise<void>) => Promise<void>;
  syncSoon: () => void;
  /** After a file is removed, so the editor can drop the photos that showed it. */
  onRemoved: (id: string) => void;
};

/** The files attached to an entry: list, add, open, download and remove. */
export function useEntryAttachments({
  db,
  userId,
  entryId,
  files,
  withEntry,
  syncSoon,
  onRemoved,
}: Options) {
  const { t } = useTranslation();
  const [items, setItems] = useState<Attachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const status = useSyncStatus((state) => state.status);

  const reload = useCallback(
    () => listAttachments(db, entryId).then(setItems, () => undefined),
    [db, entryId],
  );
  useEffect(() => {
    void reload();
  }, [reload, status]);

  /** Imports a picked file. Resolves to the new attachment, or null if refused. */
  const add = async (picked: File): Promise<Attachment | null> => {
    setMessage(null);
    setBusy(true);
    const id = crypto.randomUUID();
    try {
      const imported = await importFile(userId, id, picked);
      if (!imported.ok) {
        setMessage(t(`attachments.${imported.problem}`));
        return null;
      }
      let added: Attachment | null = null;
      await withEntry(async () => {
        added = await addAttachment(db, { id, userId, entryId, ...imported.file });
      });
      await reload();
      return added;
    } catch {
      // The copy may exist without its row; the next open sweeps it.
      setMessage(t('attachments.addFailed'));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const retry = async (item: Attachment) => {
    setMessage(null);
    await retryUpload(db, item.id);
    syncSoon();
    await reload();
  };

  const download = async (item: Attachment) => {
    setMessage(null);
    try {
      const file = await files.file(item);
      if (!file) throw new Error('missing');
      await reload();
      saveToComputer(file, item.originalFilename);
    } catch {
      setMessage(t('attachments.openFailed'));
    }
  };

  const remove = async (item: Attachment) => {
    setMessage(null);
    try {
      const localNames = await removeAttachment(db, item.id);
      await deleteLocalFiles(userId, localNames);
      files.forget(item.id);
      onRemoved(item.id);
      syncSoon();
    } finally {
      await reload();
    }
  };

  return { items, busy, message, add, retry, download, remove };
}

export type EntryAttachments = ReturnType<typeof useEntryAttachments>;

/** Small preview of a photo from its local copy; a file icon otherwise. */
function Thumbnail({ item, files }: { item: Attachment; files: LocalFiles }) {
  const [url, setUrl] = useState<string | null>(null);
  const image = isImageType(item.mimeType);
  useEffect(() => {
    if (!image) return;
    let live = true;
    void files.photoUrl(item.id).then((next) => {
      if (live) setUrl(next);
    });
    return () => {
      live = false;
    };
  }, [files, item.id, item.uploadState, image]);

  if (url) {
    // A local blob: URL; next/image cannot optimize or load those.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" draggable={false} className="size-full object-cover" />;
  }
  const Icon = image ? PhotoIcon : FileText;
  return (
    <span className="flex size-full flex-col items-center justify-center gap-0.5 px-1 text-text">
      <Icon size={18} aria-hidden />
      <span className="max-w-full truncate font-label text-[10px] text-muted">
        {item.originalFilename.split('.').pop()?.toUpperCase()}
      </span>
    </span>
  );
}

/** Thumbnails between the title and the text. Hidden when the entry has no files. */
export function AttachmentStrip({
  attachments: { items, message, retry, download },
  files,
  onOpenPhoto,
  onRemove,
}: {
  attachments: EntryAttachments;
  files: LocalFiles;
  onOpenPhoto: (id: string) => void;
  /** Asks to remove a file; omitted for read-only entries. */
  onRemove?: (item: Attachment) => void;
}) {
  const { t } = useTranslation();
  if (items.length === 0 && !message) return null;
  return (
    <section aria-label={t('attachments.title')} className="mb-3">
      {items.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {items.map((item) => {
            const state =
              item.uploadState === 'uploaded' ? null : t(`attachments.${item.uploadState}`);
            const label = `${t('attachments.open', { name: item.originalFilename })}${state ? `. ${state}` : ''}`;
            const open = () => {
              if (item.uploadState === 'failed') void retry(item);
              else if (isImageType(item.mimeType)) onOpenPhoto(item.id);
              else void download(item);
            };
            return (
              <li key={item.id} className="group relative">
                <button
                  type="button"
                  title={label}
                  aria-label={label}
                  onClick={open}
                  className="relative block size-16 cursor-pointer overflow-hidden rounded-xl border border-border bg-secondary hover:opacity-90 focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <Thumbnail item={item} files={files} />
                  {item.uploadState !== 'uploaded' ? (
                    <span
                      aria-hidden
                      className={`absolute inset-x-0 bottom-0 h-1 ${
                        item.uploadState === 'failed' ? 'bg-danger' : 'bg-accent'
                      }`}
                    />
                  ) : null}
                </button>
                {onRemove ? (
                  <button
                    type="button"
                    onClick={() => onRemove(item)}
                    aria-label={t('attachments.remove', { name: item.originalFilename })}
                    title={t('attachments.remove', { name: item.originalFilename })}
                    className="absolute -right-1.5 -top-1.5 flex size-6 cursor-pointer items-center justify-center rounded-full border border-border bg-surface text-text opacity-0 shadow-sm group-hover:opacity-100 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
                  >
                    <X size={14} aria-hidden />
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {message ? (
        <p role="alert" className="mt-2 font-body text-sm text-danger">
          {message}
        </p>
      ) : null}
    </section>
  );
}

/** Opens and closes a native <dialog> with `open`. */
function useModal(open: boolean) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return ref;
}

/** "Add to this entry": a photo in the text, a photo or a file under the title. */
export function AddDialog({
  open,
  busy,
  onClose,
  onPicked,
}: {
  open: boolean;
  busy: boolean;
  onClose: () => void;
  onPicked: (kind: AddKind, file: File) => void;
}) {
  const { t } = useTranslation();
  const ref = useModal(open);
  const titleId = useId();
  const photoInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const kind = useRef<AddKind>('photo');

  const choose = (next: AddKind) => {
    kind.current = next;
    // Still inside the click, so the browser lets the picker open.
    (next === 'file' ? fileInput : photoInput).current?.click();
    onClose();
  };
  const picked = (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = '';
    if (file) onPicked(kind.current, file);
  };

  const option = (next: AddKind, label: string, Icon: LucideIcon) => (
    <button
      type="button"
      disabled={busy}
      onClick={() => choose(next)}
      className="flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-2xl px-4 text-left font-label text-base text-text hover:bg-secondary disabled:cursor-default disabled:opacity-50"
    >
      <Icon size={22} aria-hidden />
      {label}
    </button>
  );

  return (
    <>
      <dialog
        ref={ref}
        onCancel={(event) => {
          event.preventDefault();
          onClose();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
        aria-labelledby={titleId}
        className={`${glassPanel} m-auto w-[min(92vw,380px)] rounded-[28px] p-4 text-text backdrop:bg-text/30`}
      >
        <div className="flex items-center justify-between pb-2 pl-4">
          <h2 id={titleId} className="font-title text-xl">
            {t('attachments.addTitle')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('attachments.close')}
            className="flex size-11 cursor-pointer items-center justify-center rounded-full hover:bg-secondary"
          >
            <X size={20} aria-hidden />
          </button>
        </div>
        {option('inlinePhoto', t('attachments.photoInText'), Pilcrow)}
        {option('photo', t('attachments.addPhoto'), PhotoIcon)}
        {option('file', t('attachments.add'), Paperclip)}
      </dialog>
      <input
        ref={photoInput}
        type="file"
        accept={PHOTO_ACCEPT}
        hidden
        onChange={(event) => picked(event.currentTarget)}
      />
      <input
        ref={fileInput}
        type="file"
        accept={FILE_ACCEPT}
        hidden
        onChange={(event) => picked(event.currentTarget)}
      />
    </>
  );
}

/** A photo at full size, with download and remove. */
export function PhotoViewer({
  item,
  files,
  readOnly,
  onDownload,
  onRemove,
  onClose,
}: {
  item: Attachment | null;
  files: LocalFiles;
  readOnly: boolean;
  onDownload: (item: Attachment) => void;
  onRemove: (item: Attachment) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const ref = useModal(item !== null);
  const titleId = useId();
  const [url, setUrl] = useState<{ id: string; url: string | null } | null>(null);

  useEffect(() => {
    if (!item) return;
    let live = true;
    void files.photoUrl(item.id).then((next) => {
      if (live) setUrl({ id: item.id, url: next });
    });
    return () => {
      live = false;
    };
  }, [files, item]);

  const shown = item && url?.id === item.id ? url : null;
  const iconButton =
    'flex size-11 cursor-pointer items-center justify-center rounded-full text-text hover:bg-secondary';

  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      aria-labelledby={titleId}
      className={`${glassPanel} m-auto flex max-h-[94dvh] w-[min(96vw,1100px)] flex-col rounded-[28px] p-2 text-text backdrop:bg-text/60 [&:not([open])]:hidden`}
    >
      <div className="flex items-center gap-1 pl-4">
        <h2 id={titleId} className="flex-1 truncate font-label text-base">
          {item?.originalFilename}
        </h2>
        {item ? (
          <>
            <button
              type="button"
              onClick={() => onDownload(item)}
              aria-label={t('attachments.download')}
              title={t('attachments.download')}
              className={iconButton}
            >
              <Download size={20} aria-hidden />
            </button>
            {readOnly ? null : (
              <button
                type="button"
                onClick={() => onRemove(item)}
                aria-label={t('attachments.remove', { name: item.originalFilename })}
                title={t('attachments.removeConfirm')}
                className={iconButton}
              >
                <Trash2 size={20} aria-hidden />
              </button>
            )}
          </>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          aria-label={t('attachments.close')}
          title={t('attachments.close')}
          className={iconButton}
        >
          <X size={22} aria-hidden />
        </button>
      </div>
      <div className="flex min-h-64 flex-1 items-center justify-center overflow-hidden rounded-[22px] bg-secondary">
        {shown?.url ? (
          // A local blob: URL; next/image cannot optimize or load those.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={shown.url}
            alt={item?.originalFilename ?? ''}
            className="max-h-[calc(94dvh-4.5rem)] w-auto max-w-full object-contain"
          />
        ) : (
          <p className="p-8 font-label text-sm text-muted">
            {shown ? t('attachments.notHere') : t('attachments.downloading')}
          </p>
        )}
      </div>
    </dialog>
  );
}
