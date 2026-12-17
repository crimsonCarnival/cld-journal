import type { ReactNode } from 'react';

import { AppFrame } from '@/components/app-frame';
import { DataProvider } from '@/data/data-provider';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <DataProvider>
      <AppFrame>{children}</AppFrame>
    </DataProvider>
  );
}
