'use client';

import { useTranslation } from 'react-i18next';

import { StatusScreen } from './status-screen';

export function UnsupportedBrowser() {
  const { t } = useTranslation();
  return <StatusScreen title={t('web.unsupported.title')} body={t('web.unsupported.body')} />;
}
