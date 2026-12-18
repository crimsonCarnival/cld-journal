import type { ReactNode } from 'react';

import { AppFrame } from '@/components/app-frame';
import { DataProvider } from '@/data/data-provider';
import { JournalLockGate } from '@/lock/journal-lock';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <DataProvider>
      <JournalLockGate>
        <AppFrame>{children}</AppFrame>
      </JournalLockGate>
    </DataProvider>
  );
}
