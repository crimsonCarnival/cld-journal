import { EMOTION_KEYS, MOOD_KEYS } from '@journal/core';
import { describe, expect, it } from 'vitest';

import { createI18n, resolveLanguage } from './index';

describe('resolveLanguage', () => {
  it('uses an explicit preference over the device', () => {
    expect(resolveLanguage('es', ['en-US'])).toBe('es');
  });

  it('matches the first supported device locale by base language', () => {
    expect(resolveLanguage('system', ['pt-BR', 'es-CO', 'en-US'])).toBe('es');
    expect(resolveLanguage('system', ['EN_gb'])).toBe('en');
  });

  it('falls back to English', () => {
    expect(resolveLanguage('system', ['fr-FR'])).toBe('en');
    expect(resolveLanguage('system', [])).toBe('en');
  });
});

describe.each(['en', 'es'] as const)('%s resources', (lang) => {
  const i18n = createI18n(lang);
  void i18n.init();

  it('labels every mood level and emotion key from @journal/core', () => {
    for (const key of [
      ...Object.values(MOOD_KEYS).map((k) => `mood.${k}`),
      ...EMOTION_KEYS.map((k) => `emotion.${k}`),
    ]) {
      expect(i18n.exists(key), key).toBe(true);
    }
  });

  it('pluralizes', () => {
    expect(i18n.t('calendar.entryCount', { count: 1 })).toMatch(/^1 /);
    expect(i18n.t('calendar.entryCount', { count: 3 })).toMatch(/^3 /);
    expect(i18n.t('calendar.entryCount', { count: 1 })).not.toBe(
      i18n.t('calendar.entryCount', { count: 3 }).replace('3', '1'),
    );
  });
});
