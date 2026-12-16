import {
  CoreBridge,
  DEFAULT_TOOLBAR_ITEMS,
  PlaceholderBridge,
  RichText,
  TenTapStartKit,
  Toolbar,
  useEditorBridge,
  type ToolbarItem,
} from '@10play/tentap-editor';
import { EMPTY_DOC, isEmptyDoc, sanitizeDoc, type EmotionKey, type MoodLevel } from '@journal/core';
import { randomUUID } from 'expo-crypto';
import { router, usePreventRemove } from 'expo-router';
import { Star, Tag as TagIcon, Trash2, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ScreenFrame } from '@/components/screen';

import { EntryAttachments } from '@/components/entry-attachments';
import { EntryDetails } from '@/components/entry-details';
import { deviceTimeZone } from '@/lib/format';
import { createAutosave, type Autosave, type AutosaveStatus } from '@/services/autosave';
import { useData } from '@/services/data-provider';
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
};

export function EntryEditor({ db, syncSoon, entryId, initial, journalAt }: Props) {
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
    initialContent: initial?.contentJson ?? EMPTY_DOC,
    autofocus: initial === null,
    avoidIosKeyboard: true,
    bridgeExtensions: [
      ...TenTapStartKit,
      PlaceholderBridge.configureExtension({ placeholder: t('editor.placeholder') }),
      CoreBridge.configureCSS(`
        * { background-color: ${colors.surface}; color: ${colors.text}; }
        ${editorFontCss}
        h1, h2, h3, h4, h5, h6 { font-family: Kirsty, serif; font-weight: normal; }
        body { font-family: SourceSerif, serif; font-size: 18px; line-height: 1.65; padding: 0 20px; }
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
          patch.content || !created.current ? sanitizeDoc(await editor.getJSON()).doc : undefined;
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

      {initial && initial.droppedContent > 0 ? (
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
          {userId ? (
            <EntryAttachments
              db={db}
              userId={userId}
              entryId={entryId}
              withEntry={withEntry}
              syncSoon={syncSoon}
            />
          ) : null}
        </ScrollView>
      ) : null}

      <View className="flex-1">
        <RichText editor={editor} />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="absolute bottom-0 w-full"
      >
        <Toolbar editor={editor} items={toolbarItems} />
      </KeyboardAvoidingView>
    </ScreenFrame>
  );
}
