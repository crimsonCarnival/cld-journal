import {
  EMOTION_KEYS,
  MOOD_KEYS,
  MOOD_LEVELS,
  normalizeTagName,
  type EmotionKey,
  type MoodLevel,
} from '@journal/core';
import { Angry, Frown, Laugh, Meh, Plus, Smile, X, type LucideIcon } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Chip } from '@/components/chip';
import type { Tag } from '@/storage/tags';
import { useTheme } from '@/theme/theme-provider';

export const MOOD_ICONS: Record<MoodLevel, LucideIcon> = {
  1: Angry,
  2: Frown,
  3: Meh,
  4: Smile,
  5: Laugh,
};

type Props = {
  mood: MoodLevel | null;
  emotions: EmotionKey[];
  tags: Tag[];
  /** Every live tag, for suggestions. */
  allTags: Tag[];
  onMoodChange: (mood: MoodLevel | null) => void;
  onEmotionsChange: (emotions: EmotionKey[]) => void;
  /** Adds the tag with this name, creating it if needed. */
  onAddTag: (name: string) => void;
  onRemoveTag: (tagId: string) => void;
};

/** Mood, emotions and tags of an entry. All optional; nothing here is required. */
export function EntryDetails(props: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [tagInput, setTagInput] = useState('');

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
    <View className="gap-4 px-5 pb-4">
      <View>
        <Text className="mb-2 font-title text-lg text-text">{t('mood.label')}</Text>
        <View accessibilityRole="radiogroup" className="flex-row justify-between">
          {MOOD_LEVELS.map((level) => {
            const Icon = MOOD_ICONS[level];
            const selected = props.mood === level;
            return (
              <Pressable
                key={level}
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={t(`mood.${MOOD_KEYS[level]}`)}
                // Tapping the selected mood clears it: mood is optional.
                onPress={() => props.onMoodChange(selected ? null : level)}
                className={`size-12 items-center justify-center rounded-full ${
                  selected ? 'bg-accent' : 'active:bg-secondary'
                }`}
              >
                <Icon color={selected ? colors.onAccent : colors.text} size={26} />
              </Pressable>
            );
          })}
        </View>
      </View>

      <View>
        <Text className="mb-2 font-title text-lg text-text">{t('editor.details.emotions')}</Text>
        <View className="flex-row flex-wrap gap-2">
          {EMOTION_KEYS.map((key) => (
            <Chip
              key={key}
              label={t(`emotion.${key}`)}
              selected={props.emotions.includes(key)}
              onPress={() => toggleEmotion(key)}
            />
          ))}
        </View>
      </View>

      <View>
        <Text className="mb-2 font-title text-lg text-text">{t('editor.details.tags')}</Text>
        <View className="flex-row flex-wrap gap-2">
          {props.tags.map((tag) => (
            <Chip
              key={tag.id}
              label={tag.name}
              selected
              role="button"
              accessibilityLabel={t('editor.details.removeTag', { name: tag.name })}
              onPress={() => props.onRemoveTag(tag.id)}
              trailing={<X color={colors.onAccent} size={14} />}
            />
          ))}
        </View>
        <TextInput
          value={tagInput}
          onChangeText={setTagInput}
          onSubmitEditing={() => addTag(tagInput)}
          placeholder={t('editor.details.addTag')}
          placeholderTextColor={colors.muted}
          returnKeyType="done"
          autoCapitalize="none"
          maxLength={50}
          className="font-body mt-2 min-h-12 rounded-lg border border-border px-3 text-base text-text"
        />
        {typed ? (
          <View className="mt-2 flex-row flex-wrap gap-2">
            {suggestions.map((tag) => (
              <Chip
                key={tag.id}
                label={tag.name}
                selected={false}
                role="button"
                onPress={() => addTag(tag.name)}
              />
            ))}
            {exactExists ? null : (
              <Chip
                label={t('editor.details.createTag', { name: tagInput.trim() })}
                selected={false}
                role="button"
                onPress={() => addTag(tagInput)}
                trailing={<Plus color={colors.text} size={14} />}
              />
            )}
          </View>
        ) : null}
      </View>
    </View>
  );
}
