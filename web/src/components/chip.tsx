'use client';

import type { ReactNode } from 'react';

type Props = {
  label: string;
  selected: boolean;
  onClick: () => void;
  /** checkbox (default) and radio report their state; button is a plain action. */
  role?: 'checkbox' | 'radio' | 'button';
  /** Overrides the label for screen readers (e.g. "Remove tag: work"). */
  ariaLabel?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
};

/** A rounded toggle (mobile's Chip): filters, emotions, tags. */
export function Chip({
  label,
  selected,
  onClick,
  role = 'checkbox',
  ariaLabel,
  leading,
  trailing,
}: Props) {
  return (
    <button
      type="button"
      role={role === 'button' ? undefined : role}
      aria-checked={role === 'button' ? undefined : selected}
      aria-label={ariaLabel}
      onClick={onClick}
      className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border px-4 font-label text-sm transition-colors ${
        selected
          ? 'border-accent bg-accent text-on-accent'
          : 'border-border-strong bg-surface/60 text-text hover:bg-secondary'
      }`}
    >
      {leading}
      {label}
      {trailing}
    </button>
  );
}
