import { describe, expect, it } from 'vitest';

import { formatDayHeading, formatEntryTime, formatWeekday } from './format';

describe('format', () => {
  it('formats a journal date as the same calendar day in any language', () => {
    expect(formatDayHeading('2026-12-16', 'en')).toBe('Wednesday, December 16, 2026');
    expect(formatWeekday('2026-12-16', 'es')).toBe('miércoles');
  });

  it("shows an entry's time on the writer's clock", () => {
    expect(formatEntryTime('2026-12-16T23:30:00Z', 'Europe/Madrid', 'en')).toBe('12:30 AM');
  });
});
