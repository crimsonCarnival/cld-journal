'use client';

import type { DeleteOutcome } from '@journal/data';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useAuth } from '@/auth/auth-provider';
import { FormError, PrimaryButton, TextField } from '@/components/form';
import { SubScreen } from '@/components/screen';
import { deleteAccountAndWipe, useData } from '@/data/data-provider';

const MESSAGES = {
  wrongPassword: 'deleteAccount.wrongPassword',
  offline: 'deleteAccount.offline',
  failed: 'deleteAccount.failed',
} as const satisfies Record<Exclude<DeleteOutcome, 'deleted'>, string>;

/** Deletes the account after the password is entered again (mobile's screen). */
export function DeleteAccountScreen() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const data = useData();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const email = session?.user.email;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!data || !email || !password || busy) return;
    setBusy(true);
    setError(null);
    const outcome = await deleteAccountAndWipe(data, email, password).catch(
      (): DeleteOutcome => 'failed',
    );
    if (outcome === 'deleted') {
      // A full load: the server then sees the session is gone.
      window.location.replace('/sign-in');
      return;
    }
    setError(t(MESSAGES[outcome]));
    setBusy(false);
  };

  return (
    <SubScreen title={t('deleteAccount.title')}>
      <form onSubmit={(event) => void submit(event)} className="flex flex-col pb-10">
        <p className="mb-4 font-body text-base text-text">{t('deleteAccount.body')}</p>
        <p className="mb-6 font-body text-sm text-muted">{t('deleteAccount.exportFirst')}</p>
        <FormError message={error} />
        <TextField
          label={t('deleteAccount.password')}
          hint={t('deleteAccount.passwordHint')}
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <PrimaryButton
          label={t(busy ? 'deleteAccount.working' : 'deleteAccount.confirm')}
          loading={busy}
        />
      </form>
    </SubScreen>
  );
}
