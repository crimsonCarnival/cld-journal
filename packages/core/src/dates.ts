// Journal time model:
//   journal_at      timestamptz — the instant the entry is "about", stored UTC
//   entry_timezone  IANA zone the user was in (e.g. "America/Bogota")
//   entry_date      local calendar date of journal_at in entry_timezone
//
// entry_date is what the calendar groups by. It is derived, never typed in
// independently, so an entry written at 23:30 in Bogotá stays on that day
// even when viewed later from Madrid (where it is already tomorrow).

/** Calendar date (YYYY-MM-DD) of `instant` as seen in `timeZone`. */
export function localDateOf(instant: Date, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD; formatToParts avoids relying on that.
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes): string => {
    const value = parts.find((p) => p.type === type)?.value;
    if (!value) throw new Error(`Missing ${type} for ${timeZone}`);
    return value;
  };
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** YYYY-MM-DD that is also a real calendar day (rejects 2026-02-30). */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}
