import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { TextInput } from 'react-native';

import { EmptyState, Screen } from '@/components/screen';
import { useTheme } from '@/theme/theme-provider';

export default function SearchScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [query, setQuery] = useState('');

  return (
    <Screen title={t('tabs.search')}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder={t('search.placeholder')}
        placeholderTextColor={colors.muted}
        accessibilityLabel={t('search.placeholder')}
        returnKeyType="search"
        className="min-h-12 rounded-md border border-border-strong bg-surface px-3 text-base text-text"
      />
      {query.trim() ? <EmptyState message={t('search.empty')} /> : null}
    </Screen>
  );
}
