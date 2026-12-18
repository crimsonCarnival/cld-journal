import type { ReactNode } from 'react';

import { JournalMark } from './journal-mark';

/** Full-page message shown instead of the app (other tab, unsupported browser). */
export function StatusScreen({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-6">
      <div className="flex w-full max-w-[420px] flex-col items-center gap-4 text-center">
        <JournalMark width={88} />
        <h1 className="font-title text-3xl text-text">{title}</h1>
        <p className="font-body text-base text-muted">{body}</p>
        {children}
      </div>
    </main>
  );
}
