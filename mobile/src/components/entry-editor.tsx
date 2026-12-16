import {
  CoreBridge,
  DEFAULT_TOOLBAR_ITEMS,
  PlaceholderBridge,
  TenTapStartKit,
  Toolbar,
  useEditorBridge,
  type ToolbarItem,
} from '@10play/tentap-editor';
import {
  attachmentSrc,
  EMPTY_DOC,
  fromEditorDoc,
  imageAttachmentIds,
  isEmptyDoc,
  sanitizeDoc,
  toEditorDoc,
  withoutImagesOf,
  type EmotionKey,
  type MoodLevel,
} from '@journal/core';
import { randomUUID } from 'expo-crypto';
import { router, usePreventRemove } from 'expo-router';
import { Check, Plus, Star, Tag as TagIcon, Trash2, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AppState,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ScreenFrame } from '@/components/screen';

import { AddSheet, AttachmentStrip, useEntryAttachments } from '@/components/entry-attachments';
import { EntryDetails } from '@/components/entry-details';
import { RichTextWithSelectionMenu } from '@/components/selection-menu';
import { deviceTimeZone } from '@/lib/format';
import { scrollToImageScript } from '@/lib/selection-menu';
import { deleteDisplayCopy, displayUri } from '@/services/attachment-files';
import { photoPlaceholder } from '@/services/inline-photos';
import { createAutosave, type Autosave, type AutosaveStatus } from '@/services/autosave';
import { useData } from '@/services/data-provider';
import { useEditorRequests } from '@/stores/editor-requests';
import { getEntryEmotions, setEntryEmotions } from '@/storage/emotions';
import { createEntry, moveToTrash, updateEntry, type Entry } from '@/storage/entries';
import type { SqlDb } from '@/storage/sql';
import { createTag, getEntryTags, listTags, setEntryTags, type Tag } from '@/storage/tags';
import { editorThemeOptions } from '@/theme/editor-theme';
import { editorFontCss } from '@/theme/fonts';
import { useTheme } from '@/theme/theme-provider';

import { GlassBackdrop } from './glass';
import { useKeyboardVisible } from './use-keyboard-visible';

/**
 * What changed since the last save. Content is read from the editor at save
 * time. `create` asks for the entry to exist even if it is still empty (it is
 * about to get tags or emotions, whose rows must be queued after it).
 */
type Patch = { title?: string; content?: true; mood?: MoodLevel | null; create?: true };

// TenTap's built-in labels are English only; map them onto our keys.
const TOOLBAR_KEYS = {
  Bold: 'bold',
  Italic: 'italic',
  Underline: 'underline',
  Strikethrough: 'strike',
  Code: 'code',
  'Task list': 'taskList',
  Link: 'link',
  Heading: 'heading',
  Quote: 'quote',
  'Ordered list': 'orderedList',
  'Bullet list': 'bulletList',
  Indent: 'indent',
  Outdent: 'outdent',
  Undo: 'undo',
  Redo: 'redo',
} as const;

type Props = {
  db: SqlDb;
  syncSoon: () => void;
  entryId: string;
  /** null for a new entry: it is created on the first save that has text. */
  initial: Entry | null;
  /** New entries only: when the entry is about. Defaults to when it was opened. */
  journalAt?: string;
  /** Display copies (data: URIs) of the photos in the text, by attachment id (ADR 0002). */
  inlinePhotos?: Record<string, string>;
};

export function EntryEditor({ db, syncSoon, entryId, initial, journalAt, inlinePhotos }: Props) {
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();

  const userId = useData()?.userId;
  const compact = useKeyboardVisible();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const [favorite, setFavorite] = useState(initial?.isFavorite ?? false);
  const [openedAt] = useState(() => journalAt ?? new Date().toISOString());
  const created = useRef(initial !== null);
  const [isCreated, setIsCreated] = useState(initial !== null);
  const autosaveRef = useRef<Autosave<Patch> | null>(null);

  const readOnly = initial?.readOnly ?? false;
  const [formatting, setFormatting] = useState(false);
  const [adding, setAdding] = useState(false);
  // Display copies by attachment id; a ref because it only feeds setContent and inserts.
  const displays = useRef<Record<string, string>>({ ...inlinePhotos });
  const placeholder = photoPlaceholder(t('attachments.notHere'), colors.secondary, colors.muted);
  const display = (id: string) => displays.current[id] ?? placeholder;
  const [showDetails, setShowDetails] = useState(false);
  const [mood, setMood] = useState<MoodLevel | null>(initial?.mood ?? null);
  const [emotions, setEmotions] = useState<EmotionKey[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [allTags, setAllTags] = useState<Tag[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [entryEmotions, entryTags, everyTag] = await Promise.all([
        initial ? getEntryEmotions(db, entryId) : [],
        initial ? getEntryTags(db, entryId) : [],
        listTags(db),
      ]);
      if (cancelled) return;
      setEmotions(entryEmotions);
      setTags(entryTags);
      setAllTags(everyTag);
    })();
    return () => {
      cancelled = true;
    };
  }, [db, entryId, initial]);

  const editor = useEditorBridge({
    ...editorThemeOptions(scheme, colors),
    // The first content reads the prop: refs must not be read during render.
    initialContent: initial
      ? toEditorDoc(initial.contentJson, (id) => inlinePhotos?.[id] ?? placeholder)
      : EMPTY_DOC,
    autofocus: initial === null,
    editable: !readOnly,
    bridgeExtensions: [
      ...TenTapStartKit,
      PlaceholderBridge.configureExtension({ placeholder: t('editor.placeholder') }),
      CoreBridge.configureCSS(`
        * { background-color: ${colors.surface}; color: ${colors.text}; }
        ${editorFontCss}
        h1, h2, h3, h4, h5, h6 { font-family: Kirsty, serif; font-weight: normal; }
        body { font-family: SourceSerif, serif; font-size: 18px; line-height: 1.65; margin: 0; padding: 0; overflow-x: hidden; }
        .ProseMirror { padding: 0 20px; box-sizing: border-box; max-width: 100%; overflow-wrap: anywhere; }
        img { max-width: 100%; height: auto; }
        a { color: ${colors.accent}; }
        blockquote { border-left: 3px solid ${colors.border}; padding-left: 1rem; }
        .is-editor-empty:first-child::before { color: ${colors.muted}; }
      `),
    ],
    onChange: () => autosaveRef.current?.change({ content: true }),
  });

  useEffect(() => {
    const autosave = createAutosave<Patch>({
      onStatus: setStatus,
      save: async (patch) => {
        // Sanitize on save as well as on load: what is stored is always clean.
        // Creating reads the content even without a content change, so an
        // entry created for its mood still gets any text typed before.
        const contentJson =
          patch.content || !created.current
            ? sanitizeDoc(fromEditorDoc(await editor.getJSON())).doc
            : undefined;
        const newTitle = patch.title === undefined ? undefined : patch.title.trim() || null;

        if (!created.current) {
          // Opening "new entry" and leaving without writing must not create one.
          const hasSomething =
            patch.create ||
            (patch.mood !== undefined && patch.mood !== null) ||
            newTitle ||
            (contentJson && !isEmptyDoc(contentJson));
          if (!hasSomething) return;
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

    // The OS may kill a backgrounded app: write everything before that.
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void autosave.flush();
    });
    return () => {
      sub.remove();
      autosave.dispose();
    };
  }, [db, editor, entryId, openedAt, syncSoon]);

  // Leaving the screen (close button, back gesture, hardware back) with
  // unsaved edits waits for the last save. If it fails, stay so the text is
  // not lost.
  const unsaved = status === 'dirty' || status === 'saving' || status === 'failed';
  const disablePreventionRef = useRef<() => void>(() => undefined);
  const disablePrevention = usePreventRemove(unsaved, ({ repeat }) => {
    void autosaveRef.current?.flush().then((ok) => {
      if (!ok) return;
      disablePreventionRef.current();
      repeat();
    });
  });
  useEffect(() => {
    disablePreventionRef.current = disablePrevention;
  }, [disablePrevention]);

  const toolbarItems = useMemo<ToolbarItem[]>(
    () =>
      DEFAULT_TOOLBAR_ITEMS.map((item) => {
        const key = item.label ? TOOLBAR_KEYS[item.label as keyof typeof TOOLBAR_KEYS] : undefined;
        return key ? { ...item, label: t(`editor.toolbar.${key}`) } : item;
      }),
    [t],
  );

  const toggleFavorite = () => {
    const next = !favorite;
    setFavorite(next);
    void updateEntry(db, entryId, { isFavorite: next }).then(syncSoon, () => setFavorite(!next));
  };

  const trash = async () => {
    if (!(await autosaveRef.current?.flush())) return;
    await moveToTrash(db, entryId);
    syncSoon();
    router.back();
  };

  const changeMood = (next: MoodLevel | null) => {
    setMood(next);
    autosaveRef.current?.change({ mood: next });
  };

  /**
   * Tag and emotion rows reference the entry, so their inserts must be queued
   * after the entry's own: create it first (through autosave, which never
   * runs two saves at once) and only then write the links.
   */
  const withEntry = async (write: () => Promise<void>) => {
    const autosave = autosaveRef.current;
    if (!autosave) return;
    if (!created.current) autosave.change({ create: true });
    if (!(await autosave.flush())) return;
    await write();
    syncSoon();
  };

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
    const tag = await createTag(db, { id: randomUUID(), name });
    if (!allTags.some((known) => known.id === tag.id)) setAllTags((all) => [...all, tag]);
    if (!tags.some((assigned) => assigned.id === tag.id)) applyTags([...tags, tag]);
  };

  /** A file was removed from the strip: drop the photos in the text that showed it. */
  const dropInlinePhoto = async (id: string) => {
    if (userId) deleteDisplayCopy(userId, id);
    delete displays.current[id];
    const stored = sanitizeDoc(fromEditorDoc(await editor.getJSON())).doc;
    if (!imageAttachmentIds(stored).includes(id)) return;
    // setContent reports a change, which autosave picks up.
    editor.setContent(toEditorDoc(withoutImagesOf(stored, id), display));
  };

  const attachments = useEntryAttachments({
    db,
    userId: userId ?? '',
    entryId,
    withEntry,
    syncSoon,
    onRemoved: (id) => void dropInlinePhoto(id).catch(() => undefined),
  });

  const pick = async (kind: 'inlinePhoto' | 'photo' | 'file') => {
    setAdding(false);
    const added = await attachments.add(kind === 'file' ? 'file' : 'photo');
    if (!added || kind !== 'inlinePhoto' || !userId) return;
    // Without a display copy the photo still lands in the strip; the text is left alone.
    const uri = await displayUri(userId, added.id, added.localName).catch(() => null);
    if (!uri) return;
    displays.current[added.id] = uri;
    editor.insertContent({
      type: 'image',
      attrs: { src: uri, alt: added.originalFilename, title: attachmentSrc(added.id) },
    });
  };

  const openPhoto = (id: string) =>
    router.push({ pathname: '/attachment/[id]', params: { id, entryId } });

  // Requests from the photo viewer: scroll to a photo, or drop a removed one.
  const showInText = useEditorRequests((state) => state.showInText);
  const removedInViewer = useEditorRequests((state) => state.removed);
  const clearRequests = useEditorRequests((state) => state.clear);
  const { reload: reloadAttachments } = attachments;
  useEffect(() => {
    if (!showInText && !removedInViewer) return;
    if (showInText) editor.injectJS(scrollToImageScript(showInText));
    if (removedInViewer) {
      void dropInlinePhoto(removedInViewer).catch(() => undefined);
      void reloadAttachments();
    }
    clearRequests();
    // dropInlinePhoto reads refs and the editor only; it need not re-run the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, showInText, removedInViewer, clearRequests, reloadAttachments]);

  return (
    <ScreenFrame paper>
      <View className="mx-3 mt-2 flex-row items-center overflow-hidden rounded-xl border border-glass-edge px-1">
        <GlassBackdrop />
        <View pointerEvents="none" className="absolute inset-0 bg-glass" />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('editor.close')}
          onPress={() => router.back()}
          className="size-12 items-center justify-center rounded-full active:bg-secondary"
        >
          <X color={colors.text} size={24} />
        </Pressable>
        <Text
          accessibilityLiveRegion="polite"
          className={`font-body flex-1 px-2 text-sm ${status === 'failed' ? 'text-danger' : 'text-muted'}`}
        >
          {status === 'idle' ? null : t(`editor.status.${status}`)}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t(showDetails ? 'editor.details.hide' : 'editor.details.show')}
          accessibilityState={{ expanded: showDetails }}
          onPress={() => setShowDetails((shown) => !shown)}
          className={`size-12 items-center justify-center rounded-full ${
            showDetails ? 'bg-secondary' : 'active:bg-secondary'
          }`}
        >
          <TagIcon color={colors.text} size={22} />
        </Pressable>
        {isCreated ? (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(favorite ? 'editor.unfavorite' : 'editor.favorite')}
              accessibilityState={{ selected: favorite }}
              onPress={toggleFavorite}
              className="size-12 items-center justify-center rounded-full active:bg-secondary"
            >
              <Star color={colors.text} fill={favorite ? colors.text : 'transparent'} size={22} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('editor.moveToTrash')}
              onPress={() => void trash()}
              className="size-12 items-center justify-center rounded-full active:bg-secondary"
            >
              <Trash2 color={colors.text} size={22} />
            </Pressable>
          </>
        ) : null}
      </View>

      {readOnly ? (
        <Text className="font-body mx-5 mb-2 rounded-lg bg-secondary p-3 text-sm text-text">
          {t('editor.readOnlyNewer')}
        </Text>
      ) : null}

      {initial && initial.droppedContent > 0 && !readOnly ? (
        <Text className="font-body mx-5 mb-2 rounded-lg bg-secondary p-3 text-sm text-text">
          {t('editor.droppedContent')}
        </Text>
      ) : null}

      <TextInput
        value={title}
        onChangeText={(value) => {
          setTitle(value);
          autosaveRef.current?.change({ title: value });
        }}
        placeholder={t('editor.titlePlaceholder')}
        placeholderTextColor={colors.muted}
        maxLength={200}
        editable={!readOnly}
        returnKeyType="next"
        onSubmitEditing={() => editor.focus('start')}
        className={`px-5 font-title text-text ${compact ? 'py-1 text-xl' : 'py-2 text-[28px]'}`}
      />

      {showDetails ? (
        <ScrollView
          className={`border-b border-border ${compact ? 'max-h-[40%]' : 'max-h-[55%]'}`}
          keyboardShouldPersistTaps="handled"
        >
          <EntryDetails
            mood={mood}
            emotions={emotions}
            tags={tags}
            allTags={allTags}
            onMoodChange={changeMood}
            onEmotionsChange={changeEmotions}
            onAddTag={(name) => void addTag(name).catch(() => undefined)}
            onRemoveTag={(tagId) => applyTags(tags.filter((tag) => tag.id !== tagId))}
          />
        </ScrollView>
      ) : null}

      {userId && !compact ? <AttachmentStrip attachments={attachments} userId={userId} /> : null}

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="flex-1"
      >
        <RichTextWithSelectionMenu editor={editor} onImageTap={openPhoto} readOnly={readOnly} />
        {readOnly ? null : formatting ? (
          <View className="flex-row items-center border-t border-border bg-surface">
            <View className="flex-1">
              <Toolbar editor={editor} items={toolbarItems} hidden={false} />
            </View>
            <Pressable
              accessibilityRole="button"
              onPress={() => setFormatting(false)}
              className="min-h-12 flex-row items-center gap-1 px-4 active:opacity-60"
            >
              <Check color={colors.text} size={22} />
              <Text className="font-label text-base text-text">{t('editor.bar.done')}</Text>
            </Pressable>
          </View>
        ) : (
          <View className="flex-row items-center gap-2 border-t border-border bg-surface px-3 py-2">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('editor.bar.format')}
              onPress={() => setFormatting(true)}
              className="min-h-12 flex-row items-center gap-2 rounded-full bg-secondary px-5 active:opacity-70"
            >
              <Text className="font-title text-xl text-text">Aa</Text>
              <Text className="font-label text-base text-text">{t('editor.bar.format')}</Text>
            </Pressable>
            {userId ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('editor.bar.add')}
                onPress={() => setAdding(true)}
                className="min-h-12 flex-row items-center gap-2 rounded-full bg-secondary px-5 active:opacity-70"
              >
                <Plus color={colors.text} size={22} />
                <Text className="font-label text-base text-text">{t('editor.bar.add')}</Text>
              </Pressable>
            ) : null}
            <View className="flex-1" />
            {compact && attachments.items.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => Keyboard.dismiss()}
                className="min-h-12 justify-center rounded-full bg-secondary px-4 active:opacity-70"
              >
                <Text className="font-label text-base text-text">
                  {t('attachments.count', { count: attachments.items.length })}
                </Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </KeyboardAvoidingView>
      <AddSheet
        visible={adding}
        busy={attachments.busy}
        onClose={() => setAdding(false)}
        onPick={(kind) => void pick(kind).catch(() => undefined)}
      />
    </ScreenFrame>
  );
}
