'use client';

import {
  deletePermanently,
  listEntries,
  referencedLocalNames,
  restoreFromTrash,
  type EntrySummary,
} from '@journal/data';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { EmptyState, SubScreen } from '@/components/screen';
import { useData } from '@/data/data-provider';
import { useReloadKey } from '@/data/use-reload-key';
import { sweepLocalFiles } from '@/storage/attachment-files';

// The trash only holds what the user deleted, so it stays small: one read.
const LIMIT = 500;

/** Entries moved to the trash: restore, or delete forever on every device. */
export function TrashScreen() {
  const { t, i18n } = useTranslation();
  const data = useData();
  const reloadKey = useReloadKey();
  const [entries, setEntries] = useState<EntrySummary[] | null>(null);
  const [deleting, setDeleting] = useState<EntrySummary | null>(null);

  const reload = useCallback(
    () =>
      data
        ? listEntries(data.db, { trashed: true, limit: LIMIT }).then(setEntries)
        : Promise.resolve(),
    [data],
  );

  useEffect(() => {
    void reload();
  }, [reload, reloadKey]);

  if (!data) return null;

  const restore = async (id: string) => {
    await restoreFromTrash(data.db, id);
    data.syncSoon();
    await reload();
  };

  const deleteForever = async (id: string) => {
    await deletePermanently(data.db, id);
    // The entry's files went with it; drop this browser's copies now.
    await sweepLocalFiles(data.userId, await referencedLocalNames(data.db)).catch(() => undefined);
    data.syncSoon();
    await reload();
  };

  const dateFormat = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' });

  return (
    <SubScreen title={t('trash.title')}>
      {entries?.length === 0 ? (
        <EmptyState message={t('trash.empty')} />
      ) : (
        <ul>
          {entries?.map((entry) => (
            <li key={entry.id} className="border-b border-border py-4">
              <p className="truncate font-title text-xl text-text">
                {entry.title ?? t('journal.untitled')}
              </p>
              <p className="font-body text-xs text-muted">
                {dateFormat.format(new Date(entry.journalAt))}
              </p>
              {entry.contentText ? (
                <p className="mt-1 line-clamp-2 font-body text-base text-muted">
                  {entry.contentText}
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void restore(entry.id)}
                  className="min-h-11 cursor-pointer rounded-full bg-secondary px-5 font-label text-sm text-text hover:opacity-80"
                >
                  {t('trash.restore')}
                </button>
                <button
                  type="button"
                  onClick={() => setDeleting(entry)}
                  className="min-h-11 cursor-pointer rounded-full px-5 font-label text-sm text-danger hover:bg-secondary"
                >
                  {t('trash.deleteForever')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={deleting !== null}
        title={t('trash.deleteConfirmTitle')}
        body={t('trash.deleteConfirmBody')}
        confirmLabel={t('trash.deleteForever')}
        danger
        onConfirm={() => {
          const entry = deleting;
          setDeleting(null);
          if (entry) void deleteForever(entry.id);
        }}
        onCancel={() => setDeleting(null)}
      />
    </SubScreen>
  );
}
