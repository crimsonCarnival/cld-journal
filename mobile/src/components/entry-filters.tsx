import { addDays, MOOD_KEYS, MOOD_LEVELS, type MoodLevel } from '@journal/core';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, View } from 'react-native';

import { Chip } from '@/components/chip';
import { MOOD_ICONS } from '@/components/entry-details';
import type { EntryFilter } from '@/storage/entries';
import type { Tag } from '@/storage/tags';
import { useTheme } from '@/theme/theme-provider';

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

/** `today` is the device's local date, so "last 7 days" means the user's days. */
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

const toggle = <T,>(list: T[], value: T) =>
  list.includes(value) ? list.filter((v) => v !== value) : [...list, value];

type Props = {
  value: FilterState;
  onChange: (next: FilterState) => void;
  tags: Tag[];
};

/** Mood, tag and period filters. */
export function EntryFilters({ value, onChange, tags }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <View className="gap-3 pb-3">
      <View>
        <Text className="mb-1 font-title text-base text-text">{t('journal.period.label')}</Text>
        <View accessibilityRole="radiogroup" className="flex-row flex-wrap gap-2">
          {(['all', 'week', 'month', 'year'] as const).map((period) => (
            <Chip
              key={period}
              role="radio"
              label={t(`journal.period.${period}`)}
              selected={value.period === period}
              onPress={() => onChange({ ...value, period })}
            />
          ))}
        </View>
      </View>

      <View>
        <Text className="mb-1 font-title text-base text-text">{t('mood.label')}</Text>
        <View className="flex-row gap-2">
          {MOOD_LEVELS.map((level) => {
            const Icon = MOOD_ICONS[level];
            const selected = value.moods.includes(level);
            return (
              <Pressable
                key={level}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={t(`mood.${MOOD_KEYS[level]}`)}
                onPress={() => onChange({ ...value, moods: toggle(value.moods, level) })}
                className={`size-11 items-center justify-center rounded-full border ${
                  selected ? 'border-accent bg-accent' : 'border-border bg-surface'
                }`}
              >
                <Icon color={selected ? colors.onAccent : colors.text} size={22} />
              </Pressable>
            );
          })}
        </View>
      </View>

      <View className="flex-row">
        <Chip
          role="checkbox"
          label={t('attachments.filter')}
          selected={value.withAttachments}
          onPress={() => onChange({ ...value, withAttachments: !value.withAttachments })}
        />
      </View>

      {tags.length > 0 ? (
        <View>
          <Text className="mb-1 font-title text-base text-text">{t('editor.details.tags')}</Text>
          <View className="flex-row flex-wrap gap-2">
            {tags.map((tag) => (
              <Chip
                key={tag.id}
                label={`#${tag.name}`}
                selected={value.tagIds.includes(tag.id)}
                onPress={() => onChange({ ...value, tagIds: toggle(value.tagIds, tag.id) })}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}
