'use client';

import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { useData } from '@/data/data-provider';

import { AppNav } from './app-nav';
import { GlassBackdrop } from './glass';
import { StatusScreen } from './status-screen';

/** Chrome around the signed-in screens; waits for the account's data. */
export function AppFrame({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const data = useData();
  if (!data) return <StatusScreen title={t('common.appName')} body={t('web.opening')} />;
  return (
    <div className="flex min-h-dvh flex-col pb-24 lg:pb-0 lg:pl-62">
      <GlassBackdrop />
      <AppNav />
      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  );
}
