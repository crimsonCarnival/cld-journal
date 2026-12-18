import { describe, expect, it } from 'vitest';

import { groupByDay } from './group-by-day';

const entry = (id: string, entryDate: string) => ({ id, entryDate });

describe('groupByDay', () => {
  it('puts consecutive entries of one local day in one section, in list order', () => {
    const sections = groupByDay([
      entry('a', '2026-12-16'),
      entry('b', '2026-12-16'),
      entry('c', '2026-12-15'),
    ]);
    expect(sections.map((s) => [s.date, s.data.map((e) => e.id)])).toEqual([
      ['2026-12-16', ['a', 'b']],
      ['2026-12-15', ['c']],
    ]);
  });

  it('returns no sections for no entries', () => {
    expect(groupByDay([])).toEqual([]);
  });
});
