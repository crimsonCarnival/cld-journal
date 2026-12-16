import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, Text } from 'react-native';

import type { AuthErrorKey } from '@/services/auth';
import { resendEmail, secondsUntilResend, type EmailKind } from '@/services/resend-email';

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
        <Text accessibilityLiveRegion="polite" className="text-center font-body text-sm text-muted">
          {t('auth.checkEmail.requested')}
        </Text>
      ) : result && result !== 'sending' ? (
        <FormError message={t(result)} />
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ busy, disabled }}
        disabled={disabled}
        onPress={() => void send()}
        className="min-h-12 items-center justify-center rounded-full border border-border-strong px-3 active:bg-secondary"
      >
        <Text
          className={`text-center font-label text-base ${disabled ? 'text-muted' : 'text-accent'}`}
        >
          {busy
            ? t('auth.checkEmail.sending')
            : cooling
              ? t('auth.checkEmail.wait', { seconds })
              : t('auth.checkEmail.resend')}
        </Text>
      </Pressable>
    </>
  );
}
