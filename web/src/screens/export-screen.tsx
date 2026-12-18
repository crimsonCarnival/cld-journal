'use client';

import { buildExport, exportMarkdown, MOOD_KEYS, type MoodLevel } from '@journal/core';
import { collectExport, localNamesById } from '@journal/data';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { PrimaryButton, TextField } from '@/components/form';
import { SubScreen } from '@/components/screen';
import { useData } from '@/data/data-provider';
import { saveToComputer } from '@/data/local-files';
import { buildExportZip } from '@/settings/export-zip';
import { readLocalFile } from '@/storage/attachment-files';

const MIN_PASSWORD = 8;

type Result = { entries: number; skipped: number } | 'failed' | null;

/** Mobile's export, as one encrypted zip download; nothing is uploaded anywhere. */
export function ExportScreen() {
  const { t, i18n } = useTranslation();
  const data = useData();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [problem, setProblem] = useState<'tooShort' | 'mismatch' | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);

  const run = async (event: FormEvent) => {
    event.preventDefault();
    if (!data || busy) return;
    const invalid =
      password.length < MIN_PASSWORD ? 'tooShort' : password !== confirm ? 'mismatch' : null;
    setProblem(invalid);
    if (invalid) return;
    setResult(null);
    setBusy(true);
    try {
      const exportedAt = new Date().toISOString();
      const journal = buildExport(await collectExport(data.db), exportedAt);
      const dateFormat = new Intl.DateTimeFormat(i18n.language, {
        dateStyle: 'full',
        timeStyle: 'short',
      });
      const markdown = exportMarkdown(journal, {
        untitled: t('exportScreen.untitled'),
        mood: t('exportScreen.mood'),
        moodName: (mood) => t(`mood.${MOOD_KEYS[mood as MoodLevel]}`),
        emotions: t('exportScreen.emotions'),
        tags: t('exportScreen.tags'),
        files: t('exportScreen.files'),
        photo: t('exportScreen.photo'),
        inTrash: t('exportScreen.inTrash'),
        formatDate: (entry) => dateFormat.format(new Date(entry.journalAt)),
      });

      const localNames = await localNamesById(data.db);
      const folder = `journal-export-${exportedAt.slice(0, 10)}`;
      const { zip, skipped } = await buildExportZip({
        folder,
        json: JSON.stringify(journal, null, 2),
        markdown,
        files: journal.entries
          .flatMap((entry) => entry.attachments)
          .map((file) => ({ id: file.id, localName: localNames.get(file.id) ?? null })),
        read: async (name) => {
          const file = await readLocalFile(data.userId, name);
          return file ? new Uint8Array(await file.arrayBuffer()) : null;
        },
        password,
      });
      saveToComputer(zip, `${folder}.zip`);
      setResult({ entries: journal.entries.length, skipped });
      // Not kept around once used.
      setPassword('');
      setConfirm('');
    } catch {
      // Never log it: the error may carry journal text.
      setResult('failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SubScreen title={t('exportScreen.title')}>
      <form onSubmit={(event) => void run(event)} className="flex flex-col pb-10">
        <p className="mb-4 font-body text-base text-text">{t('exportScreen.body')}</p>
        <p className="mb-2 font-body text-base text-danger">{t('web.export.warning')}</p>
        <p className="mb-2 font-body text-sm text-muted">{t('web.export.openWith')}</p>
        <p className="mb-6 font-body text-sm text-muted">{t('exportScreen.notBackup')}</p>
        <TextField
          label={t('web.export.password')}
          hint={t('web.export.passwordHint')}
          error={problem === 'tooShort' ? t('web.export.tooShort') : undefined}
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <TextField
          label={t('web.export.confirmPassword')}
          error={problem === 'mismatch' ? t('web.export.mismatch') : undefined}
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
        />
        <PrimaryButton
          label={t(busy ? 'exportScreen.working' : 'web.export.download')}
          loading={busy || !data}
        />
        <div aria-live="polite" className="mt-4">
          {result === 'failed' ? (
            <p className="font-body text-base text-danger">{t('web.export.failed')}</p>
          ) : result ? (
            <>
              <p className="font-body text-base text-text">
                {t('exportScreen.done', { count: result.entries })}
              </p>
              {result.skipped > 0 ? (
                <p className="font-body text-sm text-muted">
                  {t('exportScreen.filesSkipped', { count: result.skipped })}
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      </form>
    </SubScreen>
  );
}
