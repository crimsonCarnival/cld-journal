import { describe, expect, it } from 'vitest';

import { activeFilterCount, EMPTY_FILTERS, toEntryFilter, toggle } from './filters';

describe('toEntryFilter', () => {
  it('passes nothing extra for the empty state', () => {
    expect(toEntryFilter(EMPTY_FILTERS, '2026-12-18')).toEqual({
      favoritesOnly: false,
      moods: [],
      tagIds: [],
      withAttachments: false,
    });
  });

  it('counts today as the first of the period', () => {
    expect(toEntryFilter({ ...EMPTY_FILTERS, period: 'week' }, '2026-12-18').fromDate).toBe(
      '2026-12-12',
    );
    expect(toEntryFilter({ ...EMPTY_FILTERS, period: 'month' }, '2026-03-01').fromDate).toBe(
      '2026-01-31',
    );
  });
});

describe('activeFilterCount', () => {
  it('counts each mood and tag, files and period, never favorites', () => {
    expect(
      activeFilterCount({
        favoritesOnly: true,
        moods: [1, 5],
        tagIds: ['a'],
        withAttachments: true,
        period: 'year',
      }),
    ).toBe(5);
  });
});

describe('toggle', () => {
  it('adds a missing value and removes a present one', () => {
    expect(toggle([1, 2], 3)).toEqual([1, 2, 3]);
    expect(toggle([1, 2], 1)).toEqual([2]);
  });
});
