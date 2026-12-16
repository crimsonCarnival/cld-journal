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

/** Offset of `timeZone` from UTC at `instant`, in milliseconds. */
function offsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instant);
  const n = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  // Some engines print midnight as 24 even with h23.
  const wall = Date.UTC(
    n('year'),
    n('month') - 1,
    n('day'),
    n('hour') % 24,
    n('minute'),
    n('second'),
  );
  return wall - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * The instant at which the clock in `timeZone` shows `date` `time` (HH:mm).
 * Inverse of localDateOf, used to create an entry on a chosen day.
 *
 * A wall time skipped by a DST change resolves to a nearby real time; one
 * that happens twice resolves to either. What is guaranteed is the date:
 * localDateOf(result, timeZone) === date, falling back to noon if needed.
 */
export function zonedTimeToUtc(date: string, time: string, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [hh, mm] = time.split(':').map(Number) as [number, number];
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  // Two passes: the offset at the first guess may differ from the offset at
  // the answer when a DST change falls in between.
  const guess = wall - offsetMs(new Date(wall), timeZone);
  const result = new Date(wall - offsetMs(new Date(guess), timeZone));
  if (localDateOf(result, timeZone) === date || time === '12:00') return result;
  return zonedTimeToUtc(date, '12:00', timeZone);
}

/** `date` (YYYY-MM-DD) plus `days`, which may be negative. */
export function addDays(date: string, days: number): string {
  const ms = new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Days of `month` (YYYY-MM) laid out in weeks for a calendar grid, padded
 * with null before the 1st and after the last day. `weekStartsOn`: 0 for
 * Sunday, 1 for Monday.
 */
export function monthGrid(month: string, weekStartsOn: 0 | 1): (string | null)[] {
  const first = `${month}-01`;
  const weekday = new Date(`${first}T00:00:00Z`).getUTCDay();
  const lead = (weekday - weekStartsOn + 7) % 7;
  const days: (string | null)[] = Array<null>(lead).fill(null);
  for (let day = first; day.startsWith(month); day = addDays(day, 1)) days.push(day);
  while (days.length % 7 !== 0) days.push(null);
  return days;
}

/** YYYY-MM plus `months`, which may be negative. */
export function addMonths(month: string, months: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + months;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** YYYY-MM-DD that is also a real calendar day (rejects 2026-02-30). */
export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}
