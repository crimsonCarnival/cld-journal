import { resolveLanguage, type Language } from '@journal/i18n';

/** The supported language a browser asks for in its Accept-Language header. */
export function requestLanguage(acceptLanguage: string | null): Language {
  const tags = (acceptLanguage ?? '')
    .split(',')
    .map((part) => part.split(';')[0]?.trim() ?? '')
    .filter(Boolean);
  return resolveLanguage('system', tags);
}
