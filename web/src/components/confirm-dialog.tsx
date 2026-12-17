'use client';

import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { glassPanel } from './glass';

type Props = {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

/** A modal question with Cancel and one action (native <dialog>: focus trap and Esc for free). */
export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  danger,
  onConfirm,
  onCancel,
}: Props) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={onCancel}
      aria-labelledby="confirm-title"
      className={`${glassPanel} m-auto w-[min(92vw,420px)] rounded-[28px] p-6 text-text backdrop:bg-text/30`}
    >
      <h2 id="confirm-title" className="font-title text-2xl">
        {title}
      </h2>
      <p className="mt-2 font-body text-base text-muted">{body}</p>
      <div className="mt-6 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-12 cursor-pointer rounded-full px-5 font-label text-base text-text hover:bg-secondary"
        >
          {t('common.cancel')}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          className={`min-h-12 cursor-pointer rounded-full px-5 font-label text-base text-on-accent hover:opacity-90 ${
            danger ? 'bg-danger' : 'bg-accent'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
