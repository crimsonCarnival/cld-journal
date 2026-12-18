import type { ReactNode } from 'react';

import { JournalMark } from './journal-mark';

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-6">
      <div className="w-full max-w-[420px] px-2 pt-6 pb-4">
        <div className="mb-6 flex flex-col items-center gap-3">
          <JournalMark />
          <h1 className="font-title text-center text-[36px] text-text">{title}</h1>
        </div>
        {children}
      </div>
    </main>
  );
}
