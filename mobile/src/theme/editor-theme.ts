import { darkEditorTheme, defaultEditorTheme } from '@10play/tentap-editor';
import { radii, type ColorScheme, type ColorTokens } from '@journal/design-tokens';

/**
 * TenTap's toolbar and link bar in the app's colors instead of its own greys.
 * Typed as `object`: TenTap's theme type is recursive enough that tsc gives up
 * on it (TS2589), so it goes into the bridge options through a spread.
 */
export function editorThemeOptions(scheme: ColorScheme, c: ColorTokens): object {
  const base = scheme === 'dark' ? darkEditorTheme : defaultEditorTheme;
  const { toolbar } = base;
  const bar = {
    backgroundColor: c.surface,
    borderTopColor: c.border,
    borderBottomColor: c.border,
  };
  return {
    theme: {
      ...base,
      webview: { backgroundColor: c.surface },
      toolbar: {
        ...toolbar,
        toolbarBody: { ...toolbar.toolbarBody, ...bar, height: 56 },
        toolbarButton: { ...toolbar.toolbarButton, backgroundColor: c.surface },
        iconWrapper: { borderRadius: radii.sm, backgroundColor: c.surface, padding: 6 },
        iconWrapperActive: { backgroundColor: c.secondary },
        icon: { ...toolbar.icon, width: 30, height: 30, tintColor: c.text },
        iconDisabled: { tintColor: c.muted },
        linkBarTheme: {
          ...toolbar.linkBarTheme,
          addLinkContainer: { ...toolbar.linkBarTheme.addLinkContainer, ...bar },
          linkInput: {
            ...toolbar.linkBarTheme.linkInput,
            backgroundColor: c.surface,
            color: c.text,
          },
          placeholderTextColor: c.muted,
          doneButton: { ...toolbar.linkBarTheme.doneButton, backgroundColor: c.accent },
          doneButtonText: { color: c.onAccent },
        },
      },
    },
  };
}
