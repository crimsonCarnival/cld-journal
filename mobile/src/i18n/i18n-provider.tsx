import { createI18n, resolveLanguage } from '@journal/i18n';
import { getLocales } from 'expo-localization';
import { useEffect, useState, type ReactNode } from 'react';
import { I18nextProvider, initReactI18next } from 'react-i18next';

import { usePreferences } from '@/stores/preferences';

function deviceLocales(): string[] {
  return getLocales().map((l) => l.languageTag);
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const preference = usePreferences((s) => s.language);

  // Resources are bundled, so init completes synchronously (initAsync: false);
  // no loading state or flash of untranslated keys.
  const [i18n] = useState(() => {
    const instance = createI18n(resolveLanguage(preference, deviceLocales()));
    instance.use(initReactI18next);
    void instance.init({ initAsync: false });
    return instance;
  });

  useEffect(() => {
    const next = resolveLanguage(preference, deviceLocales());
    if (i18n.language !== next) void i18n.changeLanguage(next);
  }, [i18n, preference]);

  return <I18nextProvider i18n={i18n}>{children}</I18nextProvider>;
}
