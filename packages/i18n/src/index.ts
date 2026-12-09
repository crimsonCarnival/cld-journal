import i18next, { type i18n } from 'i18next';

import { en } from './locales/en';
import { es } from './locales/es';

export const SUPPORTED_LANGUAGES = ['en', 'es'] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];
/** What the user picked in Settings. 'system' follows the device. */
export type LanguagePreference = Language | 'system';

export const resources = {
  en: { translation: en },
  es: { translation: es },
} as const;

/**
 * Maps device locale tags (e.g. "es-CO", "en-US", "pt-BR") to a supported
 * language. Anything unsupported falls back to English.
 */
export function resolveLanguage(
  preference: LanguagePreference,
  deviceLocales: readonly string[],
): Language {
  if (preference !== 'system') return preference;
  for (const tag of deviceLocales) {
    const base = tag.toLowerCase().split(/[-_]/)[0];
    const match = SUPPORTED_LANGUAGES.find((lang) => lang === base);
    if (match) return match;
  }
  return 'en';
}

/**
 * Creates an isolated i18next instance (not the global singleton), so tests
 * and the future web client can each own one. Platform bindings
 * (react-i18next) are attached by the caller via `.use()` before init.
 */
export function createI18n(language: Language): i18n {
  return i18next.createInstance({
    lng: language,
    fallbackLng: 'en',
    supportedLngs: [...SUPPORTED_LANGUAGES],
    resources,
    interpolation: { escapeValue: false }, // React escapes output already.
    returnNull: false,
  });
}

export type { Resource } from './locales/en';
