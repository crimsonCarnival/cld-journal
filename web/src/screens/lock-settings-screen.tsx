'use client';

import { Fingerprint } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { useAuth } from '@/auth/auth-provider';
import { FormError, PrimaryButton, TextField } from '@/components/form';
import { SubScreen } from '@/components/screen';
import { biometricAvailable, registerBiometric } from '@/lock/biometric';
import { lockStorage, refreshJournalLock, useJournalLock } from '@/lock/journal-lock';
import {
  checkPasscode,
  credentialId,
  forgetLock,
  setCredentialId,
  setPasscode,
} from '@/lock/lock-store';

const MIN_PASSCODE = 4;

/** Turns the passcode on, then the lock can also open with fingerprint or face. */
function TurnOn({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const [passcode, setPasscodeValue] = useState('');
  const [repeat, setRepeat] = useState('');
  const [problem, setProblem] = useState<'tooShort' | 'mismatch' | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const storage = lockStorage();
    if (!storage || busy) return;
    const invalid =
      passcode.length < MIN_PASSCODE ? 'tooShort' : passcode !== repeat ? 'mismatch' : null;
    setProblem(invalid);
    if (invalid) return;
    setBusy(true);
    try {
      await setPasscode(storage, userId, passcode);
      refreshJournalLock(userId);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col">
      <TextField
        label={t('web.lock.passcode')}
        hint={t('web.lock.passcodeHint')}
        error={problem === 'tooShort' ? t('web.lock.tooShort') : undefined}
        type="password"
        autoComplete="off"
        value={passcode}
        onChange={(event) => setPasscodeValue(event.target.value)}
      />
      <TextField
        label={t('web.lock.repeat')}
        error={problem === 'mismatch' ? t('web.lock.mismatch') : undefined}
        type="password"
        autoComplete="off"
        value={repeat}
        onChange={(event) => setRepeat(event.target.value)}
      />
      <PrimaryButton label={t('web.lock.turnOn')} loading={busy} />
    </form>
  );
}

function BiometricSwitch({ userId, email }: { userId: string; email: string }) {
  const { t } = useTranslation();
  const [available, setAvailable] = useState(false);
  const [enabled, setEnabled] = useState(() => {
    const storage = lockStorage();
    return storage ? credentialId(storage, userId) !== null : false;
  });
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void biometricAvailable().then(setAvailable);
  }, []);

  if (!available) return null;

  const toggle = async () => {
    const storage = lockStorage();
    if (!storage || busy) return;
    setFailed(false);
    if (enabled) {
      setCredentialId(storage, userId, null);
      setEnabled(false);
      return;
    }
    setBusy(true);
    try {
      const id = await registerBiometric(t('common.appName'), email);
      if (!id) return setFailed(true);
      setCredentialId(storage, userId, id);
      setEnabled(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-y border-border py-3">
      <button
        type="button"
        role="switch"
        aria-checked={enabled}
        disabled={busy}
        onClick={() => void toggle()}
        className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-1 text-left disabled:cursor-default"
      >
        <Fingerprint size={24} aria-hidden className="text-accent" />
        <span className="flex-1">
          <span className="block font-body text-lg text-text">{t('web.lock.biometric')}</span>
          <span className="block font-body text-sm text-muted">{t('web.lock.biometricHelp')}</span>
        </span>
        <span
          aria-hidden
          className={`flex h-7 w-12 items-center rounded-full p-1 ${enabled ? 'justify-end bg-accent' : 'justify-start bg-border-strong'}`}
        >
          <span className="size-5 rounded-full bg-surface" />
        </span>
      </button>
      {failed ? (
        <p role="status" className="mt-1 font-body text-sm text-danger">
          {t('web.lock.biometricFailed')}
        </p>
      ) : null}
    </div>
  );
}

/** Turning the lock off asks for the passcode, so only its owner can. */
function TurnOff({ userId }: { userId: string }) {
  const { t } = useTranslation();
  const [passcode, setPasscodeValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const storage = lockStorage();
    if (!storage || !passcode || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await checkPasscode(storage, userId, passcode, Date.now());
      if (result.ok) {
        forgetLock(storage, userId);
        refreshJournalLock(userId);
        return;
      }
      setPasscodeValue('');
      setError(
        result.retryAt
          ? t('web.lock.wait', { count: Math.ceil((result.retryAt - Date.now()) / 1000) })
          : t('web.lock.wrong'),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-6 flex flex-col">
      <FormError message={error} />
      <TextField
        label={t('web.lock.currentPasscode')}
        type="password"
        autoComplete="off"
        value={passcode}
        onChange={(event) => setPasscodeValue(event.target.value)}
      />
      <PrimaryButton label={t('web.lock.turnOff')} loading={busy} />
    </form>
  );
}

export function LockSettingsScreen() {
  const { t } = useTranslation();
  const { session } = useAuth();
  const on = useJournalLock((s) => s.on);
  const userId = session?.user.id;

  return (
    <SubScreen title={t('web.lock.title')}>
      <div className="flex flex-col pb-10">
        <p className="mb-2 font-body text-base text-text">{t('web.lock.body')}</p>
        <p className="mb-6 font-body text-sm text-muted">{t('web.lock.thisBrowser')}</p>
        {!userId ? null : on ? (
          <>
            <p role="status" className="mb-4 font-label text-lg text-text">
              {t('web.lock.isOn')}
            </p>
            <BiometricSwitch userId={userId} email={session.user.email ?? ''} />
            <TurnOff userId={userId} />
          </>
        ) : (
          <TurnOn userId={userId} />
        )}
      </div>
    </SubScreen>
  );
}
