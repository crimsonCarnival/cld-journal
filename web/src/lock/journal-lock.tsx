'use client';

import { shouldLockOnResume } from '@journal/core';
import { Fingerprint, Lock } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';

import { useAuth } from '@/auth/auth-provider';
import { FormError, PrimaryButton, TextButton, TextField } from '@/components/form';
import { getSupabase } from '@/supabase/browser-client';

import { verifyBiometric } from './biometric';
import { checkPasscode, credentialId, isLockOn, type LockStorage } from './lock-store';
import { resetLock, type ResetOutcome } from './reset-lock';

// Optional journal lock, web's version of mobile's app lock: it covers the
// signed-in app until the passcode (or fingerprint/face) is given, at load
// and after 30 seconds in another tab or app. It hides; it does not encrypt
// (docs/SECURITY.md, "Journal lock on web").

type LockUi = {
  /** null until read for the signed-in account. */
  on: boolean | null;
  locked: boolean;
  /** The tab is hidden: cover the content (tab previews, screen sharing). */
  covered: boolean;
};

export const useJournalLock = create<LockUi>()(() => ({ on: null, locked: true, covered: false }));

/** This browser's localStorage, or null where it is blocked. */
export function lockStorage(): LockStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Re-reads the setting after Settings changed it, unlocked: the owner just proved it. */
export function refreshJournalLock(userId: string): void {
  const storage = lockStorage();
  useJournalLock.setState({ on: storage ? isLockOn(storage, userId) : false, locked: false });
}

const RESET_MESSAGES = {
  wrongPassword: 'web.lock.resetWrong',
  offline: 'web.lock.resetOffline',
  failed: 'web.lock.resetFailed',
} as const satisfies Record<Exclude<ResetOutcome, 'ok'>, string>;

function LockForm({ userId, email }: { userId: string; email: string }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'passcode' | 'reset'>('passcode');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const storage = lockStorage();
  const credential = storage ? credentialId(storage, userId) : null;

  const unlock = () => useJournalLock.setState({ locked: false });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!storage || !value || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === 'passcode') {
        const result = await checkPasscode(storage, userId, value, Date.now());
        if (result.ok) return unlock();
        setError(
          result.retryAt
            ? t('web.lock.wait', { count: Math.ceil((result.retryAt - Date.now()) / 1000) })
            : t('web.lock.wrong'),
        );
      } else {
        const outcome = await resetLock(getSupabase(), storage, { id: userId, email }, value);
        if (outcome === 'ok') {
          useJournalLock.setState({ on: false, locked: false });
          return;
        }
        setError(t(RESET_MESSAGES[outcome]));
      }
      setValue('');
    } finally {
      setBusy(false);
    }
  };

  const unlockWithBiometric = async () => {
    if (!credential || busy) return;
    setError(null);
    if (await verifyBiometric(credential)) unlock();
  };

  const switchMode = (next: 'passcode' | 'reset') => {
    setMode(next);
    setValue('');
    setError(null);
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="w-full max-w-sm">
      {mode === 'reset' ? (
        <p className="mb-4 font-body text-base text-text">{t('web.lock.resetBody')}</p>
      ) : null}
      <FormError message={error} />
      <TextField
        key={mode}
        label={t(mode === 'passcode' ? 'web.lock.passcode' : 'web.lock.accountPassword')}
        type="password"
        autoComplete={mode === 'passcode' ? 'off' : 'current-password'}
        autoFocus
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <PrimaryButton
        label={t(mode === 'passcode' ? 'web.lock.unlock' : 'web.lock.turnOff')}
        loading={busy}
      />
      {mode === 'passcode' && credential ? (
        <button
          type="button"
          onClick={() => void unlockWithBiometric()}
          className="mt-3 flex min-h-[54px] w-full cursor-pointer items-center justify-center gap-3 rounded-full border border-border-strong px-4 font-label text-lg text-text hover:bg-secondary"
        >
          <Fingerprint size={22} aria-hidden className="text-accent" />
          {t('web.lock.useBiometric')}
        </button>
      ) : null}
      <div className="mt-3">
        <TextButton
          label={t(mode === 'passcode' ? 'web.lock.forgot' : 'common.back')}
          onClick={() => switchMode(mode === 'passcode' ? 'reset' : 'passcode')}
        />
      </div>
    </form>
  );
}

/** Covers the signed-in app while locked, while the setting loads, and while the tab is hidden. */
export function JournalLockGate({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const email = session?.user.email ?? '';
  const { on, locked, covered } = useJournalLock();
  const hiddenAt = useRef<number | null>(null);

  useEffect(() => {
    if (!userId) return;
    const storage = lockStorage();
    const enabled = storage ? isLockOn(storage, userId) : false;
    // A page load is always locked when the lock is on.
    useJournalLock.setState({ on: enabled, locked: enabled, covered: false });
  }, [userId]);

  useEffect(() => {
    const onVisibility = () => {
      const { on: enabled } = useJournalLock.getState();
      if (document.visibilityState === 'hidden') {
        hiddenAt.current ??= Date.now();
        if (enabled) useJournalLock.setState({ covered: true });
        return;
      }
      const lock = shouldLockOnResume(enabled === true, hiddenAt.current, Date.now());
      hiddenAt.current = null;
      useJournalLock.setState((s) => ({ covered: false, locked: s.locked || lock }));
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const showLock = on === true && locked;
  const hidden = userId !== null && (on === null || showLock || covered);
  return (
    <>
      {/* inert: no focus, clicks or screen reader inside while covered. */}
      <div inert={hidden} aria-hidden={hidden || undefined} className="contents">
        {children}
      </div>
      {hidden ? (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 overflow-y-auto bg-background px-4 py-10">
          <Lock size={36} aria-hidden className="text-text" />
          <h1 className="font-title text-3xl text-text">
            {showLock ? t('web.lock.locked') : t('common.appName')}
          </h1>
          {showLock && userId ? <LockForm userId={userId} email={email} /> : null}
        </div>
      ) : null}
    </>
  );
}
