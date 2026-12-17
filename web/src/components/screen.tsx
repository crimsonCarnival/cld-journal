import type { ReactNode } from 'react';

/** A signed-in screen: large title, then content (mobile's Screen). */
export function Screen({ title, children }: { title?: string; children?: ReactNode }) {
  return (
    <section className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 lg:px-8">
      {title ? <h1 className="pb-3 pt-5 font-title text-[34px] text-text">{title}</h1> : null}
      <div className="flex flex-1 flex-col">{children}</div>
    </section>
  );
}

/** Heads a group inside a screen. */
export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-3 mt-6 font-title text-2xl text-text">{children}</h2>;
}

export function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-1 items-center justify-center px-8 py-16">
      <p className="w-full max-w-[360px] text-center font-body text-lg text-muted">{message}</p>
    </div>
  );
}
