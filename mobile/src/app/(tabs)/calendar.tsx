import { useTranslation } from 'react-i18next';

import { EmptyState, Screen } from '@/components/screen';

export default function CalendarScreen() {
  const { t } = useTranslation();
  return (
    <Screen title={t('tabs.calendar')}>
      <EmptyState message={t('journal.empty')} />
    </Screen>
  );
}
