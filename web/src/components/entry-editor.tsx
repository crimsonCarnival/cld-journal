'use client';

import {
  attachmentSrc,
  EMPTY_DOC,
  type EmotionKey,
  type MoodLevel,
  isImageType,
  fromEditorDoc,
  isEmptyDoc,
  sanitizeDoc,
  toEditorDoc,
} from '@journal/core';
import {
  createAutosave,
  createEntry,
  moveToTrash,
  updateEntry,
  createTag,
  getEntryEmotions,
  getEntryTags,
  listTags,
  setEntryEmotions,
  setEntryTags,
  type Attachment,
  type Autosave,
  type Tag,
  type AutosaveStatus,
  type Entry,
  type SqlDb,
} from '@journal/data';
import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import { Check, Plus, Star, Tag as TagIcon, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppLink } from '@/app-shell/app-link';
import { navigate } from '@/app-shell/navigate';
import { paths } from '@/app-shell/routes';
import { LocalFiles } from '@/data/local-files';
import { trackSave } from '@/data/pending-saves';
import { SelectionBubble } from '@/editor/bubble-menu';
import { EditorToolbar } from '@/editor/editor-toolbar';
import { journalExtensions } from '@/editor/extensions';
import { photoIdOf } from '@/editor/inline-photo';
import { deviceTimeZone } from '@/lib/format';
import { cspNonce } from '@/security/nonce';
import { usePreferences } from '@/stores/preferences';

import { ConfirmDialog } from './confirm-dialog';
import { EntryDetails } from './entry-details';
import { MOOD_ICONS } from './entry-row';
import {
  AddDialog,
  AttachmentStrip,
  PhotoViewer,
  useEntryAttachments,
  type AddKind,
} from './entry-attachments';
import { glassPanel } from './glass';

/** What changed since the last save. Content is read at save time. */
type Patch = { title?: string; content?: true; mood?: MoodLevel | null };

// editorFontSizes (design tokens) as classes: 16, 18 and 21 px.
const FONT_SIZE = { small: 'text-[16px]', medium: 'text-[18px]', large: 'text-[21px]' } as const;

type Props = {
  db: SqlDb;
  userId: string;
  syncSoon: () => void;
  entryId: string;
  /** null for a new entry: it is created on the first save that has text. */
  initial: Entry | null;
  /** When a new entry is about (from the calendar); now by default. */
  journalAt?: string;
};

export function EntryEditor({ db, userId, syncSoon, entryId, initial, journalAt }: Props) {
  const { t } = useTranslation();
  const fontSize = usePreferences((s) => s.editorFontSize);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const [favorite, setFavorite] = useState(initial?.isFavorite ?? false);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [openedAt] = useState(() => journalAt ?? new Date().toISOString());
  const created = useRef(initial !== null);
  const [isCreated, setIsCreated] = useState(initial !== null);
  const autosaveRef = useRef<Autosave<Patch> | null>(null);
  const readOnly = initial?.readOnly ?? false;
  const [addOpen, setAddOpen] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const detailsId = useId();
  const [mood, setMood] = useState<MoodLevel | null>(initial?.mood ?? null);
  const [emotions, setEmotions] = useState<EmotionKey[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [allTags, setAllTags] = useState<Tag[]>([]);
  const [viewing, setViewing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Attachment | null>(null);
  // Local copies of this entry's files as blob: URLs, freed when it closes.
  const [files] = useState(() => new LocalFiles(db, userId));
  useEffect(() => () => files.dispose(), [files]);

  // The editor's latest JSON, kept outside the editor so a save can still
  // run after the editor is destroyed (leaving the screen).
  const [initialDoc] = useState<JSONContent>(() =>
    initial ? toEditorDoc(initial.contentJson, attachmentSrc) : EMPTY_DOC,
  );
  const docRef = useRef(initialDoc);

  const editor = useEditor({
    extensions: journalExtensions({
      placeholder: t('editor.placeholder'),
      photos: {
        resolve: (id) => files.photoUrl(id),
        onOpen: (id) => setViewing(id),
        labels: {
          loading: t('attachments.downloading'),
          notHere: t('attachments.notHere'),
          open: t('web.openPhoto'),
        },
      },
    }),
    content: initialDoc,
    editable: !readOnly,
    autofocus: initial === null,
    immediatelyRender: false,
    // Tiptap adds its base stylesheet at runtime; the CSP admits it by nonce.
    injectNonce: typeof document === 'undefined' ? undefined : cspNonce(),
    editorProps: { attributes: { class: 'journal-prose outline-none' } },
    onUpdate: ({ editor: e }) => {
      docRef.current = e.getJSON();
      autosaveRef.current?.change({ content: true });
    },
  });

  useEffect(() => {
    const autosave = createAutosave<Patch>({
      onStatus: setStatus,
      save: async (patch) => {
        // Sanitize on save as well as on load: what is stored is always clean.
        const contentJson =
          patch.content || !created.current
            ? sanitizeDoc(fromEditorDoc(docRef.current)).doc
            : undefined;
        const newTitle = patch.title === undefined ? undefined : patch.title.trim() || null;

        if (!created.current) {
          // Opening "new entry" and leaving without writing must not create one.
          // A mood alone is enough: it is something the user chose to record.
          const hasMood = patch.mood !== undefined && patch.mood !== null;
          if (!newTitle && !(contentJson && !isEmptyDoc(contentJson)) && !hasMood) return;
          await createEntry(db, {
            id: entryId,
            journalAt: openedAt,
            entryTimezone: deviceTimeZone(),
            title: newTitle ?? null,
            contentJson,
            mood: patch.mood ?? null,
          });
          created.current = true;
          setIsCreated(true);
        } else {
          await updateEntry(db, entryId, {
            ...(newTitle !== undefined && { title: newTitle }),
            ...(contentJson && { contentJson }),
            ...(patch.mood !== undefined && { mood: patch.mood }),
          });
        }
        syncSoon();
      },
    });
    autosaveRef.current = autosave;

    // A hidden tab may be discarded by the browser: write everything first.
    const onHidden = () => {
      if (document.visibilityState === 'hidden') void autosave.flush();
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      // Leaving the screen: save what is left, then stop.
      trackSave(autosave.flush().finally(() => autosave.dispose()));
    };
  }, [db, entryId, openedAt, syncSoon]);

  // Emotions and tags live in their own tables; mood is a column of the entry.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [nextEmotions, nextTags, everyTag] = await Promise.all([
        getEntryEmotions(db, entryId),
        getEntryTags(db, entryId),
        listTags(db),
      ]);
      if (cancelled) return;
      setEmotions(nextEmotions);
      setTags(nextTags);
      setAllTags(everyTag);
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [db, entryId]);

  // Closing the tab with an edit not yet written: ask the browser to confirm.
  const unsaved = status === 'dirty' || status === 'saving' || status === 'failed';
  useEffect(() => {
    if (!unsaved) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      void autosaveRef.current?.flush();
      event.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [unsaved]);

  const toggleFavorite = () => {
    const next = !favorite;
    setFavorite(next);
    void updateEntry(db, entryId, { isFavorite: next }).then(syncSoon, () => setFavorite(!next));
  };

  /** Runs a write that needs the entry to exist (a file's row points at it), creating it first. */
  const withEntry = async (write: () => Promise<void>) => {
    await autosaveRef.current?.flush();
    if (!created.current) {
      await createEntry(db, {
        id: entryId,
        journalAt: openedAt,
        entryTimezone: deviceTimeZone(),
        title: title.trim() || null,
        contentJson: sanitizeDoc(fromEditorDoc(docRef.current)).doc,
      });
      created.current = true;
      setIsCreated(true);
    }
    await write();
    syncSoon();
  };

  const changeMood = (next: MoodLevel | null) => {
    setMood(next);
    autosaveRef.current?.change({ mood: next });
  };

  // Emotion and tag rows point at the entry, so it is created first if needed.
  const changeEmotions = (next: EmotionKey[]) => {
    const previous = emotions;
    setEmotions(next);
    void withEntry(() => setEntryEmotions(db, entryId, next)).catch(() => setEmotions(previous));
  };

  const applyTags = (next: Tag[]) => {
    const previous = tags;
    setTags(next);
    void withEntry(() =>
      setEntryTags(
        db,
        entryId,
        next.map((tag) => tag.id),
      ),
    ).catch(() => setTags(previous));
  };

  const addTag = async (name: string) => {
    // Returns the existing tag when the name is already taken.
    const tag = await createTag(db, { id: crypto.randomUUID(), name });
    if (!allTags.some((known) => known.id === tag.id)) setAllTags((all) => [...all, tag]);
    if (!tags.some((assigned) => assigned.id === tag.id)) applyTags([...tags, tag]);
    syncSoon();
  };

  /** A file was removed: drop the photos in the text that showed it (ADR 0002). */
  const dropInlinePhoto = useCallback(
    (id: string) => {
      if (!editor || editor.isDestroyed) return;
      const { tr } = editor.state;
      const found: { pos: number; size: number }[] = [];
      tr.doc.descendants((node, pos) => {
        if (node.type.name === 'image' && photoIdOf(node.attrs) === id) {
          found.push({ pos, size: node.nodeSize });
        }
      });
      if (found.length === 0) return;
      for (const { pos, size } of found.reverse()) tr.delete(pos, pos + size);
      editor.view.dispatch(tr);
    },
    [editor],
  );

  const attachments = useEntryAttachments({
    db,
    userId,
    entryId,
    files,
    withEntry,
    syncSoon,
    onRemoved: dropInlinePhoto,
  });

  const picked = async (kind: AddKind, file: File) => {
    const added = await attachments.add(file);
    if (!added || kind !== 'inlinePhoto' || !editor || !isImageType(added.mimeType)) return;
    const reference = attachmentSrc(added.id);
    editor
      .chain()
      .focus()
      .insertContent({
        type: 'image',
        attrs: { src: reference, title: reference, alt: added.originalFilename },
      })
      .run();
  };

  // The details button shows the chosen mood, so it is visible at a glance.
  const DetailsIcon = mood ? MOOD_ICONS[mood] : TagIcon;

  const viewed = viewing ? (attachments.items.find((item) => item.id === viewing) ?? null) : null;

  const trash = async () => {
    setConfirmTrash(false);
    if (!(await autosaveRef.current?.flush())) return;
    await moveToTrash(db, entryId);
    syncSoon();
    navigate(paths.journal, { replace: true });
  };

  return (
    <article className="flex min-h-dvh flex-1 flex-col">
      {/* Floating chrome: a rounded glass capsule over the page, never a full-width bar.
          Sized by the editor pane (container query), not the window: one row when
          the pane is wide, actions over format tools when it is narrow. */}
      <header className="@container pointer-events-none sticky top-0 z-10 px-3 pt-3">
        <div
          className={`${glassPanel} pointer-events-auto mx-auto flex w-full max-w-4xl flex-wrap items-center gap-x-1 rounded-[26px] p-1.5 shadow-lg shadow-text/5 @3xl:flex-nowrap @3xl:rounded-full`}
        >
          <AppLink
            href={paths.journal}
            aria-label={t('editor.close')}
            title={t('editor.close')}
            className="flex size-10 shrink-0 items-center justify-center rounded-full text-text hover:bg-secondary"
          >
            <Check size={22} aria-hidden />
          </AppLink>
          {editor && !readOnly ? (
            <EditorToolbar
              editor={editor}
              className="order-last basis-full border-t border-glass-edge pt-1.5 @3xl:order-none @3xl:basis-auto @3xl:flex-1 @3xl:border-t-0 @3xl:pt-0"
            />
          ) : null}
          <p
            role="status"
            className={`min-w-0 flex-1 truncate px-2 font-body text-xs @3xl:max-w-40 @3xl:flex-none @3xl:text-right ${
              status === 'failed' ? 'text-danger' : 'text-muted'
            }`}
          >
            {status === 'idle' ? '' : t(`editor.status.${status}`)}
          </p>
          <button
            type="button"
            aria-expanded={showDetails}
            aria-controls={detailsId}
            aria-label={t(showDetails ? 'editor.details.hide' : 'editor.details.show')}
            title={t(showDetails ? 'editor.details.hide' : 'editor.details.show')}
            onClick={() => setShowDetails((shown) => !shown)}
            className={`flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-text ${
              showDetails ? 'bg-secondary' : 'hover:bg-secondary'
            }`}
          >
            <DetailsIcon size={20} aria-hidden />
          </button>
          {!readOnly ? (
            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                title={t('attachments.addTitle')}
                aria-label={t('attachments.addTitle')}
                onClick={() => setAddOpen(true)}
                className="mr-1 flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-accent pl-2.5 pr-3.5 font-label text-sm text-on-accent hover:opacity-90"
              >
                <Plus size={18} aria-hidden />
                {t('web.add')}
              </button>
              {isCreated ? (
                <>
                  <button
                    type="button"
                    aria-pressed={favorite}
                    aria-label={t(favorite ? 'editor.unfavorite' : 'editor.favorite')}
                    title={t(favorite ? 'editor.unfavorite' : 'editor.favorite')}
                    onClick={toggleFavorite}
                    className="flex size-10 cursor-pointer items-center justify-center rounded-full text-accent hover:bg-secondary"
                  >
                    <Star
                      size={20}
                      aria-hidden
                      className={favorite ? 'fill-accent' : 'fill-transparent'}
                    />
                  </button>
                  <button
                    type="button"
                    aria-label={t('editor.moveToTrash')}
                    title={t('editor.moveToTrash')}
                    onClick={() => setConfirmTrash(true)}
                    className="flex size-10 cursor-pointer items-center justify-center rounded-full text-text hover:bg-secondary"
                  >
                    <Trash2 size={20} aria-hidden />
                  </button>
                </>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-5 pb-16 pt-4">
        {readOnly ? (
          <p className="mb-3 rounded-2xl bg-secondary p-3 font-body text-sm text-text">
            {t('editor.readOnlyNewer')}
          </p>
        ) : null}
        {initial?.droppedContent ? (
          <p className="mb-3 rounded-2xl bg-secondary p-3 font-body text-sm text-text">
            {t('editor.droppedContent')}
          </p>
        ) : null}
        <input
          value={title}
          readOnly={readOnly}
          onChange={(event) => {
            setTitle(event.target.value);
            autosaveRef.current?.change({ title: event.target.value });
          }}
          placeholder={t('editor.titlePlaceholder')}
          aria-label={t('editor.titlePlaceholder')}
          className="mb-2 w-full bg-transparent font-title text-[32px] text-text outline-none placeholder:text-muted"
        />
        {showDetails ? (
          <EntryDetails
            id={detailsId}
            mood={mood}
            emotions={emotions}
            tags={tags}
            allTags={allTags}
            readOnly={readOnly}
            onMoodChange={changeMood}
            onEmotionsChange={changeEmotions}
            onAddTag={(name) => void addTag(name).catch(() => undefined)}
            onRemoveTag={(tagId) => applyTags(tags.filter((tag) => tag.id !== tagId))}
          />
        ) : null}
        <AttachmentStrip
          attachments={attachments}
          files={files}
          onOpenPhoto={(id) => setViewing(id)}
          onRemove={readOnly ? undefined : (item) => setRemoving(item)}
        />
        <EditorContent
          editor={editor}
          className={`flex-1 font-body text-text ${FONT_SIZE[fontSize]}`}
        />
        {editor && !readOnly ? <SelectionBubble editor={editor} /> : null}
      </div>

      <AddDialog
        open={addOpen}
        busy={attachments.busy}
        onClose={() => setAddOpen(false)}
        onPicked={(kind, file) => void picked(kind, file)}
      />
      <PhotoViewer
        item={removing ? null : viewed}
        files={files}
        readOnly={readOnly}
        onDownload={(item) => void attachments.download(item)}
        onRemove={(item) => setRemoving(item)}
        onClose={() => setViewing(null)}
      />
      <ConfirmDialog
        open={removing !== null}
        title={t('attachments.removeConfirmTitle')}
        body={t('attachments.removeConfirmBody')}
        confirmLabel={t('attachments.removeConfirm')}
        danger
        onConfirm={() => {
          const item = removing;
          setRemoving(null);
          setViewing(null);
          if (item) void attachments.remove(item);
        }}
        onCancel={() => setRemoving(null)}
      />
      <ConfirmDialog
        open={confirmTrash}
        title={t('web.trashConfirm.title')}
        body={t('web.trashConfirm.body')}
        confirmLabel={t('web.trashConfirm.confirm')}
        danger
        onConfirm={() => void trash()}
        onCancel={() => setConfirmTrash(false)}
      />
    </article>
  );
}
