import { describe, expect, it } from 'vitest';

import {
  addDays,
  addMonths,
  isIsoDate,
  isValidTimeZone,
  localDateOf,
  monthGrid,
  zonedTimeToUtc,
} from './dates';

describe('zonedTimeToUtc', () => {
  it('is the inverse of the local wall clock', () => {
    expect(zonedTimeToUtc('2026-02-28', '22:30', 'America/Bogota').toISOString()).toBe(
      '2026-03-01T03:30:00.000Z',
    );
    expect(zonedTimeToUtc('2026-07-01', '00:30', 'Asia/Kolkata').toISOString()).toBe(
      '2026-06-30T19:00:00.000Z',
    );
  });

  it('uses the offset in force on that date, not today', () => {
    // Madrid: UTC+1 in winter, UTC+2 in summer.
    expect(zonedTimeToUtc('2026-01-15', '09:00', 'Europe/Madrid').toISOString()).toBe(
      '2026-01-15T08:00:00.000Z',
    );
    expect(zonedTimeToUtc('2026-07-15', '09:00', 'Europe/Madrid').toISOString()).toBe(
      '2026-07-15T07:00:00.000Z',
    );
  });

  it('keeps the requested date across DST gaps and overlaps', () => {
    const cases: [string, string, string][] = [
      ['2026-03-08', '02:30', 'America/New_York'], // skipped hour
      ['2026-11-01', '01:30', 'America/New_York'], // repeated hour
      ['2026-09-06', '00:15', 'America/Santiago'], // DST starts at midnight
    ];
    for (const [date, time, zone] of cases) {
      expect(localDateOf(zonedTimeToUtc(date, time, zone), zone)).toBe(date);
    }
  });
});

describe('calendar helpers', () => {
  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('adds months across year ends', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
  });

  it('lays out a month in whole weeks for either week start', () => {
    // December 2026 starts on a Tuesday and has 31 days.
    const sunday = monthGrid('2026-12', 0);
    expect(sunday.slice(0, 3)).toEqual([null, null, '2026-12-01']);
    expect(sunday.length % 7).toBe(0);
    expect(sunday.filter(Boolean)).toHaveLength(31);
    expect(monthGrid('2026-12', 1).slice(0, 2)).toEqual([null, '2026-12-01']);
  });
});

describe('localDateOf', () => {
  // 2026-03-01 03:30 UTC = Feb 28 22:30 in Bogotá (UTC-5), Mar 1 04:30 in Madrid (UTC+1)
  const instant = new Date('2026-03-01T03:30:00Z');

  it('uses the entry timezone, not UTC', () => {
    expect(localDateOf(instant, 'America/Bogota')).toBe('2026-02-28');
    expect(localDateOf(instant, 'Europe/Madrid')).toBe('2026-03-01');
    expect(localDateOf(instant, 'UTC')).toBe('2026-03-01');
  });

  it('handles DST transitions', () => {
    // US spring-forward 2026-03-08 02:00 local. 06:59 UTC = 01:59 EST, 07:00 UTC = 03:00 EDT.
    expect(localDateOf(new Date('2026-03-08T06:59:00Z'), 'America/New_York')).toBe('2026-03-08');
    // 04:59 UTC on Mar 8 is still Mar 7 23:59 EST.
    expect(localDateOf(new Date('2026-03-08T04:59:00Z'), 'America/New_York')).toBe('2026-03-07');
  });

  it('handles half-hour and far-east offsets', () => {
    expect(localDateOf(new Date('2026-06-30T19:00:00Z'), 'Asia/Kolkata')).toBe('2026-07-01');
    expect(localDateOf(new Date('2026-06-30T10:30:00Z'), 'Pacific/Kiritimati')).toBe('2026-07-01');
  });
});

describe('isValidTimeZone', () => {
  it('accepts IANA zones and rejects junk', () => {
    expect(isValidTimeZone('America/Bogota')).toBe(true);
    expect(isValidTimeZone('Not/AZone')).toBe(false);
  });
});

describe('isIsoDate', () => {
  it('rejects impossible dates and bad formats', () => {
    expect(isIsoDate('2026-02-28')).toBe(true);
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate('2026-2-1')).toBe(false);
  });
});
