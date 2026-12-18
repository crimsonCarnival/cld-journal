'use client';

import { MOOD_KEYS, MOOD_LEVELS } from '@journal/core';
import type { Tag } from '@journal/data';
import { useTranslation } from 'react-i18next';

import { toggle, type FilterState } from '@/lib/filters';

import { Chip } from './chip';
import { MOOD_ICONS } from './entry-row';

type Props = {
  value: FilterState;
  onChange: (next: FilterState) => void;
  tags: Tag[];
  /** Search has no separate favorites switch, so it shows one here. */
  withFavorites?: boolean;
};

const Label = ({ children }: { children: string }) => (
  <p className="mb-2 font-title text-base text-text">{children}</p>
);

/** Period, mood, files and tag filters (mobile's EntryFilters). */
export function EntryFilters({ value, onChange, tags, withFavorites }: Props) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4 rounded-[24px] border border-glass-edge bg-glass p-4 backdrop-blur-xl">
      <div>
        <Label>{t('journal.period.label')}</Label>
        <div
          role="radiogroup"
          aria-label={t('journal.period.label')}
          className="flex flex-wrap gap-2"
        >
          {(['all', 'week', 'month', 'year'] as const).map((period) => (
            <Chip
              key={period}
              role="radio"
              label={t(`journal.period.${period}`)}
              selected={value.period === period}
              onClick={() => onChange({ ...value, period })}
            />
          ))}
        </div>
      </div>

      <div>
        <Label>{t('mood.label')}</Label>
        <div className="flex flex-wrap gap-2">
          {MOOD_LEVELS.map((level) => {
            const Icon = MOOD_ICONS[level];
            const selected = value.moods.includes(level);
            return (
              <button
                key={level}
                type="button"
                role="checkbox"
                aria-checked={selected}
                aria-label={t(`mood.${MOOD_KEYS[level]}`)}
                title={t(`mood.${MOOD_KEYS[level]}`)}
                onClick={() => onChange({ ...value, moods: toggle(value.moods, level) })}
                className={`flex size-11 cursor-pointer items-center justify-center rounded-full border ${
                  selected
                    ? 'border-accent bg-accent text-on-accent'
                    : 'border-border-strong bg-surface/60 text-text hover:bg-secondary'
                }`}
              >
                <Icon size={22} aria-hidden />
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {withFavorites ? (
          <Chip
            label={t('journal.favoritesOnly')}
            selected={value.favoritesOnly}
            onClick={() => onChange({ ...value, favoritesOnly: !value.favoritesOnly })}
          />
        ) : null}
        <Chip
          label={t('attachments.filter')}
          selected={value.withAttachments}
          onClick={() => onChange({ ...value, withAttachments: !value.withAttachments })}
        />
      </div>

      {tags.length > 0 ? (
        <div>
          <Label>{t('editor.details.tags')}</Label>
          <div className="flex flex-wrap gap-2">
            {tags.map((tag) => (
              <Chip
                key={tag.id}
                label={`#${tag.name}`}
                selected={value.tagIds.includes(tag.id)}
                onClick={() => onChange({ ...value, tagIds: toggle(value.tagIds, tag.id) })}
              />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}
