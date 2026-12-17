'use client';

import { createI18n, type Language } from '@journal/i18n';
import { useEffect, useState, type ReactNode } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { usePreferences } from '@/stores/preferences';
import { resolveLanguage } from '@/theme/resolve';

/**
 * Binds the shared i18next resources to React. `language` comes from the
 * server (Accept-Language) on first render so server and client HTML match;
 * the signed-in user's preference replaces it once their data has loaded.
 */
export function I18nProvider({
  language: requestLanguage,
  children,
}: {
  language: Language;
  children: ReactNode;
}) {
  const language = resolveLanguage(
    usePreferences((s) => s.language),
    requestLanguage,
  );
  // Resources are bundled, so init completes synchronously (initAsync: false).
  const [i18n] = useState(() => {
    const instance = createI18n(requestLanguage);
    instance.use(initReactI18next);
    void instance.init({ initAsync: false });
    return instance;
  });

  useEffect(() => {
    if (i18n.language !== language) void i18n.changeLanguage(language);
    document.documentElement.lang = language;
  }, [i18n, language]);

  return <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;
}
