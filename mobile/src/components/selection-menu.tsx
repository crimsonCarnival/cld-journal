import { RichText, useBridgeState, type EditorBridge } from '@10play/tentap-editor';
import { getStringAsync, setStringAsync } from 'expo-clipboard';
import { Bold, Italic, Underline, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import {
  pastedTextToContent,
  placeSelectionMenu,
  readImageTap,
  readSelectionRect,
  SELECTION_RECT_SCRIPT,
  type SelectionRect,
  type Size,
} from '@/lib/selection-menu';
import { useTheme } from '@/theme/theme-provider';

type BridgeState = ReturnType<typeof useBridgeState>;
type Mark = {
  key: 'bold' | 'italic' | 'underline';
  Icon: LucideIcon;
  active: (state: BridgeState) => boolean;
  toggle: (editor: EditorBridge) => void;
};

const MARKS: Mark[] = [
  { key: 'bold', Icon: Bold, active: (s) => s.isBoldActive, toggle: (e) => e.toggleBold() },
  { key: 'italic', Icon: Italic, active: (s) => s.isItalicActive, toggle: (e) => e.toggleItalic() },
  {
    key: 'underline',
    Icon: Underline,
    active: (s) => s.isUnderlineActive,
    toggle: (e) => e.toggleUnderline(),
  },
];

/** Rough size until the menu has been measured once. */
const ESTIMATE: Size = { width: 300, height: 48 };

/**
 * The entry body with an edit menu next to the selection: Bold, Italic,
 * Underline, Cut, Copy, Paste. A double tap on empty space shows Paste and
 * Select all at the caret. The WebView's own menu is turned off
 * (`menuItems={[]}`) so the two never stack; selection handles stay native.
 * Selection state lives here so a moving selection does not re-render the
 * whole editor.
 */
export function RichTextWithSelectionMenu({
  editor,
  onImageTap,
  readOnly = false,
}: {
  editor: EditorBridge;
  /** Only Copy and Select all: the entry is from a newer app version. */
  readOnly?: boolean;
  /** An inline photo was tapped (ADR 0002). */
  onImageTap?: (attachmentId: string) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const state = useBridgeState(editor);
  const [rect, setRect] = useState<SelectionRect | null>(null);
  const [box, setBox] = useState<Size | null>(null);
  const [menu, setMenu] = useState<Size>(ESTIMATE);

  // A reloaded WebView (renderer crash, iOS remount) loses injected scripts:
  // inject again each time the editor becomes ready.
  useEffect(() => {
    if (state.isReady) editor.injectJS(SELECTION_RECT_SCRIPT);
  }, [editor, state.isReady]);

  const ranged = state.selection.from !== state.selection.to;
  const caret = rect?.caret === true && !ranged;
  const shown =
    rect !== null && box !== null && state.isReady && state.isFocused && (ranged || caret);
  const at = shown ? placeSelectionMenu(rect, box, menu) : null;

  const copy = async () => {
    const text = await editor.getSelectedText();
    if (text) await setStringAsync(text);
    return text;
  };
  const cut = async () => {
    if (await copy()) editor.insertContent('');
  };
  const paste = async () => {
    const content = pastedTextToContent(await getStringAsync());
    if (content) editor.insertContent(content);
  };
  const run = (action: () => Promise<unknown>) => () => {
    action().catch(() => undefined); // Clipboard access can be refused; nothing to undo.
  };

  const textButton = (label: string, onPress: () => void) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="h-10 justify-center rounded-xl px-3 active:opacity-60"
    >
      <Text className="font-label text-sm text-surface">{label}</Text>
    </Pressable>
  );

  return (
    <View
      className="flex-1"
      onLayout={({ nativeEvent: { layout } }) =>
        setBox({ width: layout.width, height: layout.height })
      }
    >
      <RichText
        editor={editor}
        menuItems={[]}
        exclusivelyUseCustomOnMessage={false}
        onMessage={({ nativeEvent }) => {
          const next = readSelectionRect(nativeEvent.data);
          if (next !== undefined) return setRect(next);
          const tapped = readImageTap(nativeEvent.data);
          if (tapped) onImageTap?.(tapped);
        }}
      />
      {at ? (
        <View
          accessibilityRole="toolbar"
          accessibilityLabel={t('editor.selectionMenu')}
          onLayout={({ nativeEvent: { layout } }) => {
            if (layout.width !== menu.width || layout.height !== menu.height) {
              setMenu({ width: layout.width, height: layout.height });
            }
          }}
          style={{
            left: at.left,
            top: at.top,
            elevation: 8,
            shadowColor: colors.text,
            shadowOpacity: 0.25,
            shadowRadius: 12,
            shadowOffset: { width: 0, height: 4 },
          }}
          className="absolute flex-row items-center rounded-2xl bg-text p-1"
        >
          {readOnly ? (
            <>
              {textButton(t('editor.clipboard.copy'), run(copy))}
              {textButton(t('editor.clipboard.selectAll'), () => editor.focus('all'))}
            </>
          ) : caret ? (
            <>
              {textButton(t('editor.clipboard.paste'), run(paste))}
              {textButton(t('editor.clipboard.selectAll'), () => editor.focus('all'))}
            </>
          ) : (
            <>
              {MARKS.map(({ key, Icon, active, toggle }) => {
                const on = active(state);
                return (
                  <Pressable
                    key={key}
                    accessibilityRole="button"
                    accessibilityLabel={t(`editor.toolbar.${key}`)}
                    accessibilityState={{ selected: on }}
                    onPress={() => toggle(editor)}
                    className={`size-10 items-center justify-center rounded-xl ${
                      on ? 'bg-surface' : 'active:opacity-60'
                    }`}
                  >
                    <Icon
                      color={on ? colors.text : colors.surface}
                      size={19}
                      strokeWidth={on ? 2.6 : 2}
                    />
                  </Pressable>
                );
              })}
              <View className="mx-1 h-6 w-px bg-surface opacity-30" />
              {textButton(t('editor.clipboard.cut'), run(cut))}
              {textButton(t('editor.clipboard.copy'), run(copy))}
              {textButton(t('editor.clipboard.paste'), run(paste))}
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}
