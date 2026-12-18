'use client';

import { buildExport, exportMarkdown, MOOD_KEYS, type MoodLevel } from '@journal/core';
import { collectExport, localNamesById } from '@journal/data';
import { Download, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { SubScreen } from '@/components/screen';
import { useData } from '@/data/data-provider';
import { saveToComputer } from '@/data/local-files';
import { buildExportZip } from '@/settings/export-zip';
import { readLocalFile } from '@/storage/attachment-files';

type Result = { entries: number; skipped: number } | 'failed' | null;

/** Mobile's export, as one zip download; nothing is uploaded anywhere. */
export function ExportScreen() {
  const { t, i18n } = useTranslation();
  const data = useData();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);

  const run = async () => {
    if (!data || busy) return;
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
      });
      saveToComputer(new Blob([zip as BlobPart], { type: 'application/zip' }), `${folder}.zip`);
      setResult({ entries: journal.entries.length, skipped });
    } catch {
      // Never log it: the error may carry journal text.
      setResult('failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SubScreen title={t('exportScreen.title')}>
      <div className="flex flex-col gap-4 pb-10">
        <p className="font-body text-base text-text">{t('exportScreen.body')}</p>
        <p className="font-body text-base text-danger">{t('web.export.warning')}</p>
        <p className="font-body text-sm text-muted">{t('exportScreen.notBackup')}</p>
        <button
          type="button"
          aria-busy={busy}
          disabled={!data || busy}
          onClick={() => void run()}
          className="flex min-h-14 cursor-pointer items-center justify-center gap-3 rounded-full bg-accent px-6 font-label text-lg text-on-accent hover:opacity-90 disabled:cursor-default disabled:opacity-60"
        >
          {busy ? (
            <LoaderCircle size={22} aria-hidden className="animate-spin" />
          ) : (
            <Download size={22} aria-hidden />
          )}
          {t(busy ? 'exportScreen.working' : 'web.export.download')}
        </button>
        <div aria-live="polite">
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
      </div>
    </SubScreen>
  );
}
