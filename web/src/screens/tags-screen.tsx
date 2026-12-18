'use client';

import {
  deleteTag,
  listTags,
  renameTag,
  TagNameTakenError,
  type TagWithCount,
} from '@journal/data';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ConfirmDialog } from '@/components/confirm-dialog';
import { EmptyState, SubScreen } from '@/components/screen';
import { useData } from '@/data/data-provider';
import { useReloadKey } from '@/data/use-reload-key';

type Editing = { id: string; name: string; error: string | null };

/** Every tag with its entry count: rename or delete (entries keep their text). */
export function TagsScreen() {
  const { t } = useTranslation();
  const data = useData();
  const reloadKey = useReloadKey();
  const [tags, setTags] = useState<TagWithCount[] | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<TagWithCount | null>(null);

  const reload = useCallback(
    () => (data ? listTags(data.db).then(setTags) : Promise.resolve()),
    [data],
  );

  useEffect(() => {
    void reload();
  }, [reload, reloadKey]);

  if (!data) return null;

  const saveRename = async () => {
    if (!editing) return;
    try {
      await renameTag(data.db, editing.id, editing.name);
    } catch (error) {
      setEditing({
        ...editing,
        error: t(
          error instanceof TagNameTakenError ? 'tagManager.nameTaken' : 'tagManager.invalidName',
        ),
      });
      return;
    }
    setEditing(null);
    data.syncSoon();
    await reload();
  };

  const remove = async (id: string) => {
    await deleteTag(data.db, id);
    data.syncSoon();
    await reload();
  };

  const smallButton =
    'min-h-11 cursor-pointer rounded-full px-4 font-label text-sm hover:bg-secondary';

  return (
    <SubScreen title={t('tagManager.title')}>
      {tags?.length === 0 ? (
        <EmptyState message={t('tagManager.empty')} />
      ) : (
        <ul>
          {tags?.map((tag) =>
            editing?.id === tag.id ? (
              <li key={tag.id} className="border-b border-border py-3">
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void saveRename();
                  }}
                >
                  <input
                    value={editing.name}
                    onChange={(event) =>
                      setEditing({ ...editing, name: event.target.value, error: null })
                    }
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') setEditing(null);
                    }}
                    aria-label={t('tagManager.renameLabel', { name: tag.name })}
                    aria-invalid={editing.error !== null}

                    autoFocus
                    maxLength={50}
                    className="min-h-12 w-full rounded-full border border-border-strong bg-surface/70 px-4 font-body text-base text-text outline-none focus:border-accent"
                  />
                  {editing.error ? (
                    <p role="alert" className="mt-1 font-body text-sm text-danger">
                      {editing.error}
                    </p>
                  ) : null}
                  <div className="mt-2 flex gap-2">
                    <button
                      type="submit"
                      className="min-h-11 cursor-pointer rounded-full bg-accent px-5 font-label text-sm text-on-accent hover:opacity-90"
                    >
                      {t('tagManager.save')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing(null)}
                      className={`${smallButton} text-text`}
                    >
                      {t('tagManager.cancel')}
                    </button>
                  </div>
                </form>
              </li>
            ) : (
              <li key={tag.id} className="flex items-center gap-1 border-b border-border py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-body text-lg text-text">#{tag.name}</p>
                  <p className="font-body text-sm text-muted">
                    {t('calendar.entryCount', { count: tag.entryCount })}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`${t('tagManager.rename')}: ${tag.name}`}
                  onClick={() => setEditing({ id: tag.id, name: tag.name, error: null })}
                  className={`${smallButton} text-text`}
                >
                  {t('tagManager.rename')}
                </button>
                <button
                  type="button"
                  aria-label={`${t('tagManager.delete')}: ${tag.name}`}
                  onClick={() => setDeleting(tag)}
                  className={`${smallButton} text-danger`}
                >
                  {t('tagManager.delete')}
                </button>
              </li>
            ),
          )}
        </ul>
      )}
      <ConfirmDialog
        open={deleting !== null}
        title={t('tagManager.deleteConfirmTitle')}
        body={t('tagManager.deleteConfirmBody')}
        confirmLabel={t('tagManager.delete')}
        danger
        onConfirm={() => {
          const tag = deleting;
          setDeleting(null);
          if (tag) void remove(tag.id);
        }}
        onCancel={() => setDeleting(null)}
      />
    </SubScreen>
  );
}
