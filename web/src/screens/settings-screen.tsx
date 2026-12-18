'use client';

import { unsyncedCount, useSyncStatus } from '@journal/data';
import {
  ChartColumn,
  Check,
  ChevronRight,
  CircleAlert,
  CircleUserRound,
  CloudSync,
  Download,
  LockKeyhole,
  LogOut,
  Moon,
  Smartphone,
  Sun,
  Tags,
  Trash2,
  UserX,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppLink } from '@/app-shell/app-link';
import { paths } from '@/app-shell/routes';
import { useAuth } from '@/auth/auth-provider';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Screen, SectionTitle } from '@/components/screen';
import { signOutAndWipe, useData } from '@/data/data-provider';
import { confirmSignOut } from '@/settings/sign-out';
import { usePreferences } from '@/stores/preferences';

const THEME_ICONS = { system: Smartphone, light: Sun, dark: Moon };

function AccountSection() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const data = useData();
  const { status, lastSyncedAt, unsynced } = useSyncStatus();
  const [question, setQuestion] = useState<string | null>(null);
  const answer = useRef<(yes: boolean) => void>(() => undefined);
  const [signOutFailed, setSignOutFailed] = useState(false);

  const ask = (message: string) =>
    new Promise<boolean>((resolve) => {
      answer.current = (yes) => {
        setQuestion(null);
        resolve(yes);
      };
      setQuestion(message);
    });

  const signOut = async () => {
    if (!data) return;
    setSignOutFailed(false);
    try {
      const done = await confirmSignOut({
        unsynced: () => unsyncedCount(data.db),
        confirm: ask,
        t,
        signOut: () => signOutAndWipe(data),
      });
      // A full load: the server then sees the session is gone.
      if (done) window.location.replace('/sign-in');
    } catch {
      // Still signed in, database reopened (signOutAndWipe). Never log it.
      setSignOutFailed(true);
    }
  };

  const lastSynced = lastSyncedAt
    ? t('settings.lastSynced', {
        time: new Date(lastSyncedAt).toLocaleTimeString(i18n.language, {
          hour: 'numeric',
          minute: '2-digit',
        }),
      })
    : t('settings.neverSynced');

  return (
    <div className="mb-8">
      <SectionTitle>{t('settings.account')}</SectionTitle>
      <div className="flex flex-col gap-2 border-y border-border py-4">
        <p className="flex items-center gap-3 font-body text-lg text-text">
          <CircleUserRound size={26} aria-hidden className="text-accent" />
          <span className="truncate">{session?.user.email}</span>
        </p>
        <p role="status" className="mt-1 font-body text-sm text-muted">
          {t(`settings.syncStatus.${status}`)}
        </p>
        <p className="font-body text-sm text-muted">
          {unsynced > 0 ? t('settings.unsynced', { count: unsynced }) : lastSynced}
        </p>
      </div>
      <button
        type="button"
        disabled={status === 'syncing'}
        onClick={() => void data?.syncNow()}
        className="mt-3 flex min-h-[72px] w-full cursor-pointer items-center justify-center gap-3 rounded-xl bg-accent px-4 py-4 font-label text-xl text-on-accent hover:opacity-90 disabled:cursor-default disabled:opacity-60"
      >
        <CloudSync size={28} aria-hidden />
        {t('settings.syncNow')}
      </button>
      <button
        type="button"
        onClick={() => void signOut()}
        className="mt-3 flex min-h-16 w-full cursor-pointer items-center justify-center gap-3 rounded-xl border border-border-strong px-4 font-label text-lg text-danger hover:bg-secondary"
      >
        <LogOut size={22} aria-hidden />
        {t('auth.signOut')}
      </button>
      {signOutFailed && (
        <p role="alert" className="mt-2 font-body text-sm text-danger">
          {t('settings.signOutFailed')}
        </p>
      )}
      <ConfirmDialog
        open={question !== null}
        title={t('settings.signOutConfirm.title')}
        body={question ?? ''}
        confirmLabel={t('settings.signOutConfirm.confirm')}
        danger
        onConfirm={() => answer.current(true)}
        onCancel={() => answer.current(false)}
      />
    </div>
  );
}

/** A row in a single-choice list, with mobile's round check mark. */
function RadioRow({
  label,
  selected,
  onSelect,
}: {
  label: string;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className="flex min-h-16 w-full cursor-pointer items-center gap-3 border-b border-border px-1 py-3 text-left hover:bg-secondary"
    >
      <span className="flex-1 font-body text-lg text-text">{label}</span>
      <span
        className={`flex size-6 items-center justify-center rounded-full border ${
          selected ? 'border-accent bg-accent text-on-accent' : 'border-border-strong'
        }`}
      >
        {selected ? <Check size={16} strokeWidth={3} aria-hidden /> : null}
      </span>
    </button>
  );
}

/** A row that opens one of the settings sub-screens. */
function LinkRow({
  href,
  label,
  Icon,
  alert,
}: {
  href: string;
  label: string;
  Icon: LucideIcon;
  alert?: boolean;
}) {
  return (
    <AppLink
      href={href}
      className="flex min-h-16 w-full items-center gap-3 border-b border-border px-1 py-3 hover:bg-secondary"
    >
      <Icon size={22} aria-hidden className={alert ? 'text-danger' : 'text-accent'} />
      <span className="flex-1 font-body text-lg text-text">{label}</span>
      <ChevronRight size={20} aria-hidden className="text-muted" />
    </AppLink>
  );
}

function JournalLinks() {
  const { t } = useTranslation();
  const { conflicts, refused } = useSyncStatus();
  const problems = conflicts + refused;
  return (
    <nav aria-label={t('tabs.journal')} className="mt-8 border-t border-border">
      {problems > 0 ? (
        <LinkRow
          href={paths.syncIssues}
          label={t('syncIssues.open', { count: problems })}
          Icon={CircleAlert}
          alert
        />
      ) : null}
      <LinkRow href={paths.tags} label={t('tagManager.open')} Icon={Tags} />
      <LinkRow href={paths.moodHistory} label={t('moodHistory.open')} Icon={ChartColumn} />
      <LinkRow href={paths.trash} label={t('trash.open')} Icon={Trash2} />
    </nav>
  );
}

/** Mobile's privacy section; the lock is web's own (passcode, fingerprint or face). */
function PrivacyLinks() {
  const { t } = useTranslation();
  return (
    <>
      <SectionTitle>{t('privacy.title')}</SectionTitle>
      <nav aria-label={t('privacy.title')} className="border-t border-border">
        <LinkRow href={paths.lock} label={t('web.lock.title')} Icon={LockKeyhole} />
        <LinkRow href={paths.exportJournal} label={t('privacy.export')} Icon={Download} />
        <LinkRow href={paths.deleteAccount} label={t('privacy.deleteAccount')} Icon={UserX} />
      </nav>
    </>
  );
}

/** Mobile's settings tab. */
export function SettingsScreen() {
  const { t } = useTranslation();
  const { theme, language, editorFontSize, setTheme, setLanguage, setEditorFontSize } =
    usePreferences();

  return (
    <Screen title={t('tabs.settings')}>
      <h2 className="mb-3 mt-2 font-title text-2xl text-text">{t('settings.theme.label')}</h2>
      <div
        role="radiogroup"
        aria-label={t('settings.theme.label')}
        className="flex flex-wrap gap-2"
      >
        {(['system', 'light', 'dark'] as const).map((value) => {
          const Icon = THEME_ICONS[value];
          const selected = theme === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => setTheme(value)}
              className={`flex min-h-[104px] min-w-[88px] grow basis-[28%] cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border px-2 py-4 font-label text-base ${
                selected
                  ? 'border-accent bg-accent text-on-accent'
                  : 'border-border-strong text-text hover:bg-secondary'
              }`}
            >
              <Icon size={26} aria-hidden className={selected ? undefined : 'text-accent'} />
              {t(`settings.theme.${value}`)}
            </button>
          );
        })}
      </div>

      <SectionTitle>{t('settings.language')}</SectionTitle>
      <div role="radiogroup" aria-label={t('settings.language')} className="border-t border-border">
        {(['system', 'en', 'es'] as const).map((value) => (
          <RadioRow
            key={value}
            label={t(`settings.languageOption.${value}`)}
            selected={language === value}
            onSelect={() => setLanguage(value)}
          />
        ))}
      </div>

      <SectionTitle>{t('settings.textSize.label')}</SectionTitle>
      <div
        role="radiogroup"
        aria-label={t('settings.textSize.label')}
        className="border-t border-border"
      >
        {(['small', 'medium', 'large'] as const).map((value) => (
          <RadioRow
            key={value}
            label={t(`settings.textSize.${value}`)}
            selected={editorFontSize === value}
            onSelect={() => setEditorFontSize(value)}
          />
        ))}
      </div>

      <JournalLinks />

      <PrivacyLinks />

      <AccountSection />
    </Screen>
  );
}
