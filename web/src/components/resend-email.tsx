'use client';

import { secondsUntilResend, type AuthErrorKey, type EmailKind } from '@journal/data';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { resendEmail } from '@/auth/email-links';

import { FormError } from './form';

export function ResendEmail({ kind, email }: { kind: EmailKind; email: string }) {
  const { t } = useTranslation();
  const sending = useRef(false);
  const [result, setResult] = useState<AuthErrorKey | 'sending' | 'sent' | null>(null);
  const [seconds, setSeconds] = useState(() => secondsUntilResend(kind, email));
  const cooling = seconds > 0;

  useEffect(() => {
    if (!cooling) return;
    const timer = setInterval(() => setSeconds(secondsUntilResend(kind, email)), 1000);
    return () => clearInterval(timer);
  }, [cooling, email, kind]);

  async function send() {
    if (sending.current || cooling) return;
    sending.current = true;
    setResult('sending');
    const outcome = await resendEmail(kind, email);
    setSeconds(secondsUntilResend(kind, email));
    setResult(outcome === 'blocked' ? null : outcome);
    sending.current = false;
  }

  const busy = result === 'sending';
  const disabled = cooling || busy;
  return (
    <>
      {result === 'sent' ? (
        <p aria-live="polite" className="font-body text-center text-sm text-muted">
          {t('auth.checkEmail.requested')}
        </p>
      ) : result && result !== 'sending' ? (
        <FormError message={t(result)} />
      ) : null}
      <button
        type="button"
        aria-busy={busy}
        disabled={disabled}
        onClick={() => void send()}
        className="flex min-h-12 w-full cursor-pointer items-center justify-center rounded-full border border-border-strong px-3 hover:bg-secondary disabled:cursor-default"
      >
        <span
          className={`font-label text-center text-base ${disabled ? 'text-muted' : 'text-accent'}`}
        >
          {busy
            ? t('auth.checkEmail.sending')
            : cooling
              ? t('auth.checkEmail.wait', { seconds })
              : t('auth.checkEmail.resend')}
        </span>
      </button>
    </>
  );
}
