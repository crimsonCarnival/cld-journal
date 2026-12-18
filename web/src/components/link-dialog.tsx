'use client';

import { isSafeHref } from '@journal/core';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { glassPanel } from './glass';

type Props = {
  open: boolean;
  /** The current link's address, or null when the selection has none. */
  current: string | null;
  /** A safe address to set, or '' to remove the link. */
  onSubmit: (href: string) => void;
  onCancel: () => void;
};

/** An address typed without a scheme ("example.com", "host:8080") gets https://. */
export function normalizeHref(input: string): string {
  const value = input.trim();
  if (value === '' || /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(value)) return value;
  return `https://${value}`;
}

/**
 * Asks for a link address in the app's own dialog (never window.prompt).
 * Only addresses isSafeHref accepts can be saved; the same rule sanitizeDoc
 * applies when the entry is stored.
 */
export function LinkDialog({ open, current, onSubmit, onCancel }: Props) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  const titleId = useId();
  const errorId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setValue(current ?? '');
      setInvalid(false);
      dialog.showModal();
      inputRef.current?.select();
    }
    if (!open && dialog.open) dialog.close();
  }, [open, current]);

  const submit = () => {
    const href = normalizeHref(value);
    if (href !== '' && !isSafeHref(href)) {
      setInvalid(true);
      inputRef.current?.focus();
      return;
    }
    onSubmit(href);
  };

  return (
    <dialog
      ref={ref}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      aria-labelledby={titleId}
      className={`${glassPanel} m-auto w-[min(92vw,420px)] rounded-[28px] p-6 text-text backdrop:bg-text/30`}
    >
      <form
        method="dialog"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <h2 id={titleId} className="font-title text-2xl">
          {t(current ? 'web.link.editTitle' : 'web.link.addTitle')}
        </h2>
        <label className="mt-4 block font-label text-sm text-muted">
          {t('web.link.label')}
          <input
            ref={inputRef}
            type="text"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            value={value}
            placeholder={t('web.link.placeholder')}
            aria-invalid={invalid}
            aria-describedby={invalid ? errorId : undefined}
            onChange={(event) => {
              setValue(event.target.value);
              setInvalid(false);
            }}
            className="mt-1 block min-h-12 w-full rounded-2xl border border-border bg-surface px-4 font-body text-base text-text outline-none placeholder:text-muted focus:border-accent"
          />
        </label>
        {invalid ? (
          <p id={errorId} role="alert" className="mt-2 font-body text-sm text-danger">
            {t('web.link.invalid')}
          </p>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          {current ? (
            <button
              type="button"
              onClick={() => onSubmit('')}
              className="mr-auto min-h-12 cursor-pointer rounded-full px-4 font-label text-base text-danger hover:bg-secondary"
            >
              {t('web.link.remove')}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onCancel}
            className="min-h-12 cursor-pointer rounded-full px-5 font-label text-base text-text hover:bg-secondary"
          >
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            className="min-h-12 cursor-pointer rounded-full bg-accent px-5 font-label text-base text-on-accent hover:opacity-90"
          >
            {t('web.link.save')}
          </button>
        </div>
      </form>
    </dialog>
  );
}
