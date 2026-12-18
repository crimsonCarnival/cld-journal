'use client';

import {
  discardRefused,
  keepBoth,
  keepMyVersion,
  keepServerVersion,
  listConflicts,
  listRefused,
  retryRefused,
  useSyncStatus,
  type Conflict,
  type EntryVersion,
  type RefusedChange,
} from '@journal/data';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AppLink } from '@/app-shell/app-link';
import { paths } from '@/app-shell/routes';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { EmptyState, SectionTitle, SubScreen } from '@/components/screen';
import { useData } from '@/data/data-provider';
import { useReloadKey } from '@/data/use-reload-key';

type Action = { label: string; run: () => Promise<void>; primary?: boolean };

function ActionButton({
  label,
  onClick,
  primary,
}: {
  label: string;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-11 cursor-pointer rounded-full px-5 font-label text-sm hover:opacity-80 ${
        primary ? 'bg-accent text-on-accent' : 'bg-secondary text-text'
      }`}
    >
      {label}
    </button>
  );
}

function Version({
  label,
  version,
  gone,
}: {
  label: string;
  version: EntryVersion | null;
  gone: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-1 rounded-2xl bg-secondary/60 p-3">
      <p className="font-label text-xs text-muted">{label}</p>
      {version ? (
        <>
          <p className="truncate font-title text-base text-text">
            {version.title ?? t('journal.untitled')}
          </p>
          <p className="line-clamp-4 font-body text-sm text-muted">
            {version.contentText || t('syncIssues.empty')}
          </p>
          {version.deletedAt ? (
            <p className="font-label text-xs text-muted">{t('syncIssues.inTrash')}</p>
          ) : null}
        </>
      ) : (
        <p className="font-body text-sm text-muted">{gone}</p>
      )}
    </div>
  );
}

/** Conflicts and refused changes: everything sync could not settle on its own (mobile's screen). */
export function SyncIssuesScreen() {
  const { t } = useTranslation();
  const data = useData();
  const reloadKey = useReloadKey();
  const [conflicts, setConflicts] = useState<Conflict[] | null>(null);
  const [refused, setRefused] = useState<RefusedChange[]>([]);
  const [discarding, setDiscarding] = useState<RefusedChange | null>(null);

  const reload = useCallback(
    () =>
      data
        ? Promise.all([listConflicts(data.db), listRefused(data.db)]).then(
            ([nextConflicts, nextRefused]) => {
              setConflicts(nextConflicts);
              setRefused(nextRefused);
              useSyncStatus.setState({
                conflicts: nextConflicts.length,
                refused: nextRefused.length,
              });
            },
          )
        : Promise.resolve(),
    [data],
  );

  useEffect(() => {
    void reload();
  }, [reload, reloadKey]);

  if (!data) return null;
  const { db } = data;
  const newId = () => crypto.randomUUID();

  const act = async (run: () => Promise<void>) => {
    await run();
    data.syncSoon();
    await reload();
  };

  const entryActions = (c: Extract<Conflict, { kind: 'entry' }>): Action[] => {
    const theirs = { label: t('syncIssues.keepTheirs'), run: () => keepServerVersion(db, c.id) };
    if (!c.mine) {
      return [
        { label: t('syncIssues.deleteIt'), run: () => keepMyVersion(db, c.id, newId) },
        { ...theirs, label: t('syncIssues.keepIt'), primary: true },
      ];
    }
    if (!c.server) {
      return [
        {
          label: t('syncIssues.restoreMine'),
          run: () => keepMyVersion(db, c.id, newId),
          primary: true,
        },
        { label: t('syncIssues.dismiss'), run: () => keepServerVersion(db, c.id) },
      ];
    }
    return [
      { label: t('syncIssues.keepBoth'), run: () => keepBoth(db, c.id, newId), primary: true },
      { label: t('syncIssues.keepMine'), run: () => keepMyVersion(db, c.id, newId) },
      theirs,
    ];
  };

  const thing = (table: string) =>
    table === 'journal_entries'
      ? t('syncIssues.entryThing')
      : t(`syncIssues.things.${table as 'tags'}`);

  const nothing = conflicts !== null && conflicts.length === 0 && refused.length === 0;

  return (
    <SubScreen title={t('syncIssues.title')}>
      {nothing ? (
        <EmptyState message={t('syncIssues.none')} />
      ) : (
        <>
          {conflicts && conflicts.length > 0 ? (
            <section className="mb-8">
              <SectionTitle>{t('syncIssues.conflictsTitle')}</SectionTitle>
              <p className="mb-2 font-body text-sm text-muted">{t('syncIssues.conflictsHelp')}</p>
              <ul>
                {conflicts.map((c) =>
                  c.kind === 'entry' ? (
                    <li key={c.id} className="flex flex-col gap-3 border-b border-border py-4">
                      <div className="flex flex-col gap-3 sm:flex-row">
                        <Version
                          label={t('syncIssues.thisDevice')}
                          version={c.mine}
                          gone={t('syncIssues.deletedHere')}
                        />
                        <Version
                          label={t('syncIssues.otherDevice')}
                          version={c.server}
                          gone={t('syncIssues.deletedThere')}
                        />
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {entryActions(c).map((a) => (
                          <ActionButton
                            key={a.label}
                            label={a.label}
                            primary={a.primary}
                            onClick={() => void act(a.run)}
                          />
                        ))}
                      </div>
                    </li>
                  ) : (
                    <li key={c.id} className="flex flex-col gap-2 border-b border-border py-4">
                      <p className="font-body text-base text-text">
                        {t('syncIssues.otherChange', { thing: thing(c.table) })}
                      </p>
                      <div>
                        <ActionButton
                          label={t('syncIssues.dismiss')}
                          onClick={() => void act(() => keepServerVersion(db, c.id))}
                        />
                      </div>
                    </li>
                  ),
                )}
              </ul>
            </section>
          ) : null}

          {refused.length > 0 ? (
            <section>
              <SectionTitle>{t('syncIssues.refusedTitle')}</SectionTitle>
              <p className="mb-2 font-body text-sm text-muted">{t('syncIssues.refusedHelp')}</p>
              <ul>
                {refused.map((change) => {
                  const text = t(`syncIssues.refused.${change.kind}`, {
                    thing: thing(change.table),
                  });
                  return (
                    <li
                      key={change.seq}
                      className="flex items-center gap-3 border-b border-border py-3"
                    >
                      {change.entryId ? (
                        <AppLink
                          href={paths.entry(change.entryId)}
                          className="flex-1 font-body text-base text-text underline-offset-4 hover:underline"
                        >
                          {text}
                        </AppLink>
                      ) : (
                        <p className="flex-1 font-body text-base text-text">{text}</p>
                      )}
                      <ActionButton
                        label={t('syncIssues.discard')}
                        onClick={() => setDiscarding(change)}
                      />
                    </li>
                  );
                })}
              </ul>
              <div className="mt-4">
                <ActionButton
                  primary
                  label={t('syncIssues.retryAll')}
                  onClick={() => void act(() => retryRefused(db))}
                />
              </div>
            </section>
          ) : null}
        </>
      )}
      <ConfirmDialog
        open={discarding !== null}
        title={t('syncIssues.discardConfirmTitle')}
        body={t('syncIssues.discardConfirmBody')}
        confirmLabel={t('syncIssues.discard')}
        danger
        onConfirm={() => {
          const change = discarding;
          setDiscarding(null);
          if (change) void act(() => discardRefused(db, change.seq));
        }}
        onCancel={() => setDiscarding(null)}
      />
    </SubScreen>
  );
}
