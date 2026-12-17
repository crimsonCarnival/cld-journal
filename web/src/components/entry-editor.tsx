'use client';

import {
  attachmentSrc,
  EMPTY_DOC,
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
  type Autosave,
  type AutosaveStatus,
  type Entry,
  type SqlDb,
} from '@journal/data';
import { EditorContent, useEditor, type JSONContent } from '@tiptap/react';
import { Check, Star, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppLink } from '@/app-shell/app-link';
import { navigate } from '@/app-shell/navigate';
import { paths } from '@/app-shell/routes';
import { SelectionBubble } from '@/editor/bubble-menu';
import { EditorToolbar } from '@/editor/editor-toolbar';
import { journalExtensions } from '@/editor/extensions';
import { deviceTimeZone } from '@/lib/format';
import { cspNonce } from '@/security/nonce';
import { usePreferences } from '@/stores/preferences';

import { ConfirmDialog } from './confirm-dialog';
import { glassPanel } from './glass';

/** What changed since the last save. Content is read at save time. */
type Patch = { title?: string; content?: true };

// editorFontSizes (design tokens) as classes: 16, 18 and 21 px.
const FONT_SIZE = { small: 'text-[16px]', medium: 'text-[18px]', large: 'text-[21px]' } as const;

/**
 * The last save started by an editor that closed. Opening an entry waits for
 * it, so reopening the entry just left never shows (and then re-saves) the
 * version from before that save.
 */
let lastFlush: Promise<unknown> = Promise.resolve();
export const afterPendingSaves = () => lastFlush;

type Props = {
  db: SqlDb;
  syncSoon: () => void;
  entryId: string;
  /** null for a new entry: it is created on the first save that has text. */
  initial: Entry | null;
};

export function EntryEditor({ db, syncSoon, entryId, initial }: Props) {
  const { t } = useTranslation();
  const fontSize = usePreferences((s) => s.editorFontSize);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const [favorite, setFavorite] = useState(initial?.isFavorite ?? false);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [openedAt] = useState(() => new Date().toISOString());
  const created = useRef(initial !== null);
  const [isCreated, setIsCreated] = useState(initial !== null);
  const autosaveRef = useRef<Autosave<Patch> | null>(null);
  const readOnly = initial?.readOnly ?? false;

  // The editor's latest JSON, kept outside the editor so a save can still
  // run after the editor is destroyed (leaving the screen).
  const [initialDoc] = useState<JSONContent>(() =>
    initial ? toEditorDoc(initial.contentJson, attachmentSrc) : EMPTY_DOC,
  );
  const docRef = useRef(initialDoc);

  const editor = useEditor({
    extensions: journalExtensions({
      placeholder: t('editor.placeholder'),
      photoLabel: t('web.photoOnPhone'),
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
          if (!newTitle && !(contentJson && !isEmptyDoc(contentJson))) return;
          await createEntry(db, {
            id: entryId,
            journalAt: openedAt,
            entryTimezone: deviceTimeZone(),
            title: newTitle ?? null,
            contentJson,
          });
          created.current = true;
          setIsCreated(true);
        } else {
          await updateEntry(db, entryId, {
            ...(newTitle !== undefined && { title: newTitle }),
            ...(contentJson && { contentJson }),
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
      lastFlush = autosave.flush().finally(() => autosave.dispose());
    };
  }, [db, entryId, openedAt, syncSoon]);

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

  const trash = async () => {
    setConfirmTrash(false);
    if (!(await autosaveRef.current?.flush())) return;
    await moveToTrash(db, entryId);
    syncSoon();
    navigate(paths.journal, { replace: true });
  };

  return (
    <article className="flex min-h-dvh flex-1 flex-col lg:min-h-0">
      <header className={`${glassPanel} sticky top-0 z-10 flex flex-col border-x-0 border-t-0`}>
        <div className="flex min-h-14 items-center gap-1 px-2">
          <AppLink
            href={paths.journal}
            aria-label={t('editor.close')}
            title={t('editor.close')}
            className="flex size-11 items-center justify-center rounded-full text-text hover:bg-secondary lg:hidden"
          >
            <Check size={22} aria-hidden />
          </AppLink>
          <p
            role="status"
            className={`flex-1 truncate px-2 font-body text-sm ${status === 'failed' ? 'text-danger' : 'text-muted'}`}
          >
            {status === 'idle' ? '' : t(`editor.status.${status}`)}
          </p>
          {isCreated && !readOnly ? (
            <>
              <button
                type="button"
                aria-pressed={favorite}
                aria-label={t(favorite ? 'editor.unfavorite' : 'editor.favorite')}
                title={t(favorite ? 'editor.unfavorite' : 'editor.favorite')}
                onClick={toggleFavorite}
                className="flex size-11 cursor-pointer items-center justify-center rounded-full text-accent hover:bg-secondary"
              >
                <Star
                  size={22}
                  aria-hidden
                  className={favorite ? 'fill-accent' : 'fill-transparent'}
                />
              </button>
              <button
                type="button"
                aria-label={t('editor.moveToTrash')}
                title={t('editor.moveToTrash')}
                onClick={() => setConfirmTrash(true)}
                className="flex size-11 cursor-pointer items-center justify-center rounded-full text-text hover:bg-secondary"
              >
                <Trash2 size={22} aria-hidden />
              </button>
            </>
          ) : null}
        </div>
        {editor && !readOnly ? <EditorToolbar editor={editor} /> : null}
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
        <EditorContent
          editor={editor}
          className={`flex-1 font-body text-text ${FONT_SIZE[fontSize]}`}
        />
        {editor && !readOnly ? <SelectionBubble editor={editor} /> : null}
      </div>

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
