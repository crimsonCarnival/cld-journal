import {
  CoreBridge,
  darkEditorTheme,
  DEFAULT_TOOLBAR_ITEMS,
  PlaceholderBridge,
  RichText,
  TenTapStartKit,
  Toolbar,
  useEditorBridge,
  type ToolbarItem,
} from '@10play/tentap-editor';
import { EMPTY_DOC, isEmptyDoc, sanitizeDoc } from '@journal/core';
import { router, usePreventRemove } from 'expo-router';
import { Star, Trash2, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AppState,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { createAutosave, type Autosave, type AutosaveStatus } from '@/services/autosave';
import { createEntry, moveToTrash, updateEntry, type Entry } from '@/storage/entries';
import type { SqlDb } from '@/storage/sql';
import { useTheme } from '@/theme/theme-provider';

/** What changed since the last save. Content is read from the editor at save time. */
type Patch = { title?: string; content?: true };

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

// TenTap types 	heme as RecursivePartial over React Native's recursive StyleProp,
// which makes tsc give up (TS2589) on any value. Its own dark theme goes in
// through an untyped spread instead.
const DARK_OPTIONS: object = { theme: darkEditorTheme };

const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

type Props = {
  db: SqlDb;
  syncSoon: () => void;
  entryId: string;
  /** null for a new entry: it is created on the first save that has text. */
  initial: Entry | null;
};

export function EntryEditor({ db, syncSoon, entryId, initial }: Props) {
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();

  const [title, setTitle] = useState(initial?.title ?? '');
  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const [favorite, setFavorite] = useState(initial?.isFavorite ?? false);
  const [openedAt] = useState(() => new Date().toISOString());
  const created = useRef(initial !== null);
  const autosaveRef = useRef<Autosave<Patch> | null>(null);

  const editor = useEditorBridge({
    ...(scheme === 'dark' ? DARK_OPTIONS : {}),
    initialContent: initial?.contentJson ?? EMPTY_DOC,
    autofocus: initial === null,
    avoidIosKeyboard: true,
    bridgeExtensions: [
      ...TenTapStartKit,
      PlaceholderBridge.configureExtension({ placeholder: t('editor.placeholder') }),
      CoreBridge.configureCSS(`
        * { background-color: ${colors.surface}; color: ${colors.text}; }
        body { font-size: 18px; line-height: 1.55; padding: 0 20px; }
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
        const contentJson = patch.content ? sanitizeDoc(await editor.getJSON()).doc : undefined;
        const newTitle = patch.title === undefined ? undefined : patch.title.trim() || null;

        if (!created.current) {
          // Opening "new entry" and leaving without writing must not create one.
          if (!newTitle && (!contentJson || isEmptyDoc(contentJson))) return;
          await createEntry(db, {
            id: entryId,
            journalAt: openedAt,
            entryTimezone: deviceTimezone(),
            title: newTitle ?? null,
            contentJson,
          });
          created.current = true;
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
    await autosaveRef.current?.flush();
    await moveToTrash(db, entryId);
    syncSoon();
    router.back();
  };

  return (
    <SafeAreaView className="flex-1 bg-surface">
      <View className="flex-row items-center px-2">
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
          className={`flex-1 px-2 text-sm ${status === 'failed' ? 'text-danger' : 'text-muted'}`}
        >
          {t(`editor.status.${status}`)}
        </Text>
        {initial ? (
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
        <Text className="mx-5 mb-2 rounded-lg bg-secondary p-3 text-sm text-text">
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
        className="px-5 py-2 text-2xl font-semibold text-text"
      />

      <View className="flex-1">
        <RichText editor={editor} />
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        className="absolute bottom-0 w-full"
      >
        <Toolbar editor={editor} items={toolbarItems} />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
