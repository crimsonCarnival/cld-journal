import type { EditorFontSize } from '@journal/design-tokens';
import type { LanguagePreference } from '@journal/i18n';
import { create } from 'zustand';

export type ThemePreference = 'system' | 'light' | 'dark';

type PreferencesState = {
  theme: ThemePreference;
  language: LanguagePreference;
  editorFontSize: EditorFontSize;
  setTheme: (theme: ThemePreference) => void;
  setLanguage: (language: LanguagePreference) => void;
  setEditorFontSize: (size: EditorFontSize) => void;
};

// In-memory for milestone 1. Milestone 2 persists these locally (SQLite) and
// syncs them to public.user_preferences.
export const usePreferences = create<PreferencesState>()((set) => ({
  theme: 'system',
  language: 'system',
  editorFontSize: 'medium',
  setTheme: (theme) => set({ theme }),
  setLanguage: (language) => set({ language }),
  setEditorFontSize: (editorFontSize) => set({ editorFontSize }),
}));
