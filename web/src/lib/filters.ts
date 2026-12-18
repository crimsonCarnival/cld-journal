import { addDays, type MoodLevel } from '@journal/core';
import type { EntryFilter } from '@journal/data';

// Mobile's filter model (mobile/src/components/entry-filters.tsx), so both
// clients filter the same way.

export type Period = 'all' | 'week' | 'month' | 'year';

const PERIOD_DAYS: Record<Exclude<Period, 'all'>, number> = { week: 7, month: 30, year: 365 };

/** UI filter state; `toEntryFilter` turns it into the repository's filter. */
export type FilterState = {
  favoritesOnly: boolean;
  moods: MoodLevel[];
  tagIds: string[];
  withAttachments: boolean;
  period: Period;
};

export const EMPTY_FILTERS: FilterState = {
  favoritesOnly: false,
  moods: [],
  tagIds: [],
  withAttachments: false,
  period: 'all',
};

/** `today` is the local date, so "last 7 days" means the user's days, today included. */
export function toEntryFilter(state: FilterState, today: string): EntryFilter {
  return {
    favoritesOnly: state.favoritesOnly,
    moods: state.moods,
    tagIds: state.tagIds,
    withAttachments: state.withAttachments,
    ...(state.period !== 'all' && { fromDate: addDays(today, -(PERIOD_DAYS[state.period] - 1)) }),
  };
}

/** Filters other than favorites, which has its own toggle. */
export const activeFilterCount = (state: FilterState) =>
  state.moods.length +
  state.tagIds.length +
  (state.withAttachments ? 1 : 0) +
  (state.period === 'all' ? 0 : 1);

export const toggle = <T>(list: T[], value: T) =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
