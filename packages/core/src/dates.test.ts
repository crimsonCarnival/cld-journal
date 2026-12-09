import { describe, expect, it } from 'vitest';

import { isIsoDate, isValidTimeZone, localDateOf } from './dates';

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
