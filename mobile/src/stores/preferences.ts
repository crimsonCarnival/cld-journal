import type { EditorFontSize } from '@journal/design-tokens';
import type { LanguagePreference } from '@journal/i18n';
import { create } from 'zustand';

import { DEFAULT_PREFERENCES, type Preferences } from '@/storage/preferences';

export type { ThemePreference } from '@/storage/preferences';

type Persist = (patch: Partial<Preferences>) => void;

type PreferencesState = Preferences & {
  /** Set by DataProvider while signed in; null on the sign-in screens. */
  persist: Persist | null;
  setTheme: (theme: Preferences['theme']) => void;
  setLanguage: (language: LanguagePreference) => void;
  setEditorFontSize: (size: EditorFontSize) => void;
  /** Load values from the local database WITHOUT writing them back. */
  hydrate: (preferences: Preferences) => void;
  /** Called by DataProvider on sign-in (with a persister) and sign-out (null). */
  setPersist: (persist: Persist | null) => void;
};

// The UI reads from this in-memory store, so theme and language apply
// instantly. Changes are written to SQLite and synced to
// public.user_preferences through `persist`.
export const usePreferences = create<PreferencesState>()((set, get) => {
  const update = (patch: Partial<Preferences>) => {
    set(patch);
    get().persist?.(patch);
  };
  return {
    ...DEFAULT_PREFERENCES,
    persist: null,
    setTheme: (theme) => update({ theme }),
    setLanguage: (language) => update({ language }),
    setEditorFontSize: (editorFontSize) => update({ editorFontSize }),
    hydrate: (preferences) => set(preferences),
    setPersist: (persist) => set({ persist }),
  };
});
