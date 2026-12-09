import { useTranslation } from 'react-i18next';

import { EmptyState, Screen } from '@/components/screen';

export default function JournalScreen() {
  const { t } = useTranslation();
  return (
    <Screen title={t('tabs.journal')}>
      <EmptyState message={t('journal.empty')} />
    </Screen>
  );
}
