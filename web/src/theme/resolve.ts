import type { ThemePreference } from '@journal/data';
import type { ColorScheme } from '@journal/design-tokens';
import type { Language, LanguagePreference } from '@journal/i18n';

export function resolveScheme(preference: ThemePreference, systemDark: boolean): ColorScheme {
  if (preference !== 'system') return preference;
  return systemDark ? 'dark' : 'light';
}

/** `fallback` is the language the server picked from Accept-Language. */
export function resolveLanguage(preference: LanguagePreference, fallback: Language): Language {
  return preference === 'system' ? fallback : preference;
}
