// Date formatting for lists. Intl formatters are costly to build, so they are
// cached per language (and time zone).

const cache = new Map<string, Intl.DateTimeFormat>();

function formatter(key: string, make: () => Intl.DateTimeFormat): Intl.DateTimeFormat {
  let f = cache.get(key);
  if (!f) {
    f = make();
    cache.set(key, f);
  }
  return f;
}

/** "Wednesday, December 9, 2026" for a local journal date (YYYY-MM-DD). */
export function formatDayHeading(date: string, language: string): string {
  // Noon UTC formatted in UTC: the same calendar day on every device.
  return formatter(
    `day:${language}`,
    () => new Intl.DateTimeFormat(language, { dateStyle: 'full', timeZone: 'UTC' }),
  ).format(new Date(`${date}T12:00:00Z`));
}

/** "Wednesday" for a local journal date. */
export function formatWeekday(date: string, language: string): string {
  return formatter(
    `weekday-long:${language}`,
    () => new Intl.DateTimeFormat(language, { weekday: 'long', timeZone: 'UTC' }),
  ).format(new Date(`${date}T12:00:00Z`));
}

/** "Dec 9, 2026" for a local journal date. */
export function formatShortDate(date: string, language: string): string {
  return formatter(
    `short:${language}`,
    () => new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeZone: 'UTC' }),
  ).format(new Date(`${date}T12:00:00Z`));
}

/** Time of an entry as it was on the writer's clock (its own time zone). */
export function formatEntryTime(journalAt: string, timeZone: string, language: string): string {
  return formatter(
    `time:${language}:${timeZone}`,
    () => new Intl.DateTimeFormat(language, { timeStyle: 'short', timeZone }),
  ).format(new Date(journalAt));
}

/** "December 2026" for YYYY-MM. */
export function formatMonth(month: string, language: string): string {
  return formatter(
    `month:${language}`,
    () => new Intl.DateTimeFormat(language, { month: 'long', year: 'numeric', timeZone: 'UTC' }),
  ).format(new Date(`${month}-15T12:00:00Z`));
}

/** Narrow weekday names starting at `weekStartsOn` (0 Sunday, 1 Monday). */
export function weekdayInitials(language: string, weekStartsOn: 0 | 1): string[] {
  const f = formatter(
    `weekday:${language}`,
    () => new Intl.DateTimeFormat(language, { weekday: 'narrow', timeZone: 'UTC' }),
  );
  // 2026-11-29 is a Sunday.
  return Array.from({ length: 7 }, (_, i) =>
    f.format(new Date(Date.UTC(2026, 10, 29 + weekStartsOn + i, 12))),
  );
}

/**
 * Assumption: weeks start on Monday in Spanish and on Sunday in English, the
 * usual convention for each. Hermes has no Intl.Locale week info to ask.
 */
export function weekStartFor(language: string): 0 | 1 {
  return language.startsWith('es') ? 1 : 0;
}

export const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
