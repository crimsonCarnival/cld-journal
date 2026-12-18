'use client';

import {
  EMOTION_KEYS,
  MOOD_KEYS,
  MOOD_LEVELS,
  normalizeTagName,
  type EmotionKey,
  type MoodLevel,
} from '@journal/core';
import type { Tag } from '@journal/data';
import { Plus, X } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Chip } from './chip';
import { MOOD_ICONS } from './entry-row';

type Props = {
  id?: string;
  mood: MoodLevel | null;
  emotions: EmotionKey[];
  tags: Tag[];
  /** Every live tag, for suggestions. */
  allTags: Tag[];
  readOnly: boolean;
  onMoodChange: (mood: MoodLevel | null) => void;
  onEmotionsChange: (emotions: EmotionKey[]) => void;
  /** Adds the tag with this name, creating it if needed. */
  onAddTag: (name: string) => void;
  onRemoveTag: (tagId: string) => void;
};

const Label = ({ children, id }: { children: string; id?: string }) => (
  <p id={id} className="mb-2 font-title text-lg text-text">
    {children}
  </p>
);

/** Mood, emotions and tags of an entry (mobile's EntryDetails). All optional. */
export function EntryDetails(props: Props) {
  const { t } = useTranslation();
  const [tagInput, setTagInput] = useState('');
  const moodLabel = useId();
  const { readOnly } = props;

  const toggleEmotion = (key: EmotionKey) =>
    props.onEmotionsChange(
      props.emotions.includes(key)
        ? props.emotions.filter((k) => k !== key)
        : [...props.emotions, key],
    );

  const typed = normalizeTagName(tagInput);
  const assigned = new Set(props.tags.map((tag) => tag.id));
  const suggestions = typed
    ? props.allTags
        .filter((tag) => !assigned.has(tag.id) && tag.normalizedName.includes(typed))
        .slice(0, 6)
    : [];
  const exactExists = props.allTags.some((tag) => tag.normalizedName === typed);

  const addTag = (name: string) => {
    if (!normalizeTagName(name)) return;
    props.onAddTag(name);
    setTagInput('');
  };

  return (
    <div
      id={props.id}
      className="mb-4 flex flex-col gap-5 rounded-[24px] border border-glass-edge bg-glass p-4 backdrop-blur-xl"
    >
      <div>
        <Label id={moodLabel}>{t('mood.label')}</Label>
        <div role="radiogroup" aria-labelledby={moodLabel} className="flex flex-wrap gap-2">
          {MOOD_LEVELS.map((level) => {
            const Icon = MOOD_ICONS[level];
            const selected = props.mood === level;
            return (
              <button
                key={level}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={t(`mood.${MOOD_KEYS[level]}`)}
                title={t(`mood.${MOOD_KEYS[level]}`)}
                disabled={readOnly}
                // Choosing the selected mood clears it: mood is optional.
                onClick={() => props.onMoodChange(selected ? null : level)}
                className={`flex size-12 cursor-pointer items-center justify-center rounded-full transition-colors disabled:cursor-default ${
                  selected ? 'bg-accent text-on-accent' : 'text-text hover:bg-secondary'
                }`}
              >
                <Icon size={26} aria-hidden />
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <Label>{t('editor.details.emotions')}</Label>
        <div className="flex flex-wrap gap-2">
          {EMOTION_KEYS.map((key) => (
            <Chip
              key={key}
              label={t(`emotion.${key}`)}
              selected={props.emotions.includes(key)}
              onClick={() => (readOnly ? undefined : toggleEmotion(key))}
            />
          ))}
        </div>
      </div>

      <div>
        <Label>{t('editor.details.tags')}</Label>
        {props.tags.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-2">
            {props.tags.map((tag) => (
              <Chip
                key={tag.id}
                role="button"
                label={`#${tag.name}`}
                selected
                ariaLabel={t('editor.details.removeTag', { name: tag.name })}
                onClick={() => (readOnly ? undefined : props.onRemoveTag(tag.id))}
                trailing={readOnly ? undefined : <X size={14} aria-hidden />}
              />
            ))}
          </div>
        ) : null}
        {readOnly ? null : (
          <>
            <input
              value={tagInput}
              onChange={(event) => setTagInput(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addTag(tagInput);
                }
              }}
              placeholder={t('editor.details.addTag')}
              aria-label={t('editor.details.addTag')}
              autoCapitalize="none"
              spellCheck={false}
              maxLength={50}
              className="min-h-11 w-full rounded-full border border-border-strong bg-surface/70 px-4 font-body text-base text-text outline-none placeholder:text-muted focus:border-accent"
            />
            {typed ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {suggestions.map((tag) => (
                  <Chip
                    key={tag.id}
                    role="button"
                    label={`#${tag.name}`}
                    selected={false}
                    onClick={() => addTag(tag.name)}
                  />
                ))}
                {exactExists ? null : (
                  <Chip
                    role="button"
                    label={t('editor.details.createTag', { name: tagInput.trim() })}
                    selected={false}
                    onClick={() => addTag(tagInput)}
                    leading={<Plus size={14} aria-hidden />}
                  />
                )}
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
