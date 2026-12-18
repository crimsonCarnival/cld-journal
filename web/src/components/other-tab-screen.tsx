'use client';

import { useTranslation } from 'react-i18next';

import { StatusScreen } from './status-screen';

export function OtherTabScreen({ onUseHere }: { onUseHere: () => void }) {
  const { t } = useTranslation();
  return (
    <StatusScreen title={t('web.otherTab.title')} body={t('web.otherTab.body')}>
      <button
        type="button"
        onClick={onUseHere}
        className="font-label mt-2 min-h-12 cursor-pointer rounded-full bg-accent px-6 text-lg text-on-accent hover:opacity-90"
      >
        {t('web.otherTab.useHere')}
      </button>
    </StatusScreen>
  );
}
