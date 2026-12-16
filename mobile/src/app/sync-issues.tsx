import { randomUUID } from 'expo-crypto';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';

import { BackHeader, EmptyState, ScreenFrame, SectionTitle } from '@/components/screen';
import { useData } from '@/services/data-provider';
import { useSyncStatus } from '@/services/sync-status';
import {
  discardRefused,
  keepBoth,
  keepMyVersion,
  keepServerVersion,
  listConflicts,
  listRefused,
  retryRefused,
  type Conflict,
  type EntryVersion,
  type RefusedChange,
} from '@/storage/conflicts';

type Action = { label: string; run: () => Promise<void>; primary?: boolean };

function ActionButton({
  label,
  onPress,
  primary,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className={`min-h-11 justify-center rounded-lg px-4 active:opacity-70 ${
        primary ? 'bg-accent' : 'bg-secondary'
      }`}
    >
      <Text className={`font-label text-sm ${primary ? 'text-on-accent' : 'text-text'}`}>
        {label}
      </Text>
    </Pressable>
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
    <View className="flex-1 gap-1">
      <Text className="font-label text-xs text-muted">{label}</Text>
      {version ? (
        <>
          <Text numberOfLines={1} className="font-title text-base text-text">
            {version.title ?? t('journal.untitled')}
          </Text>
          <Text numberOfLines={4} className="font-body text-sm text-muted">
            {version.contentText || t('syncIssues.empty')}
          </Text>
          {version.deletedAt ? (
            <Text className="font-label text-xs text-muted">{t('syncIssues.inTrash')}</Text>
          ) : null}
        </>
      ) : (
        <Text className="font-body text-sm text-muted">{gone}</Text>
      )}
    </View>
  );
}

/** Conflicts and refused changes: everything sync could not settle on its own. */
export default function SyncIssuesScreen() {
  const { t } = useTranslation();
  const data = useData();
  const [conflicts, setConflicts] = useState<Conflict[] | null>(null);
  const [refused, setRefused] = useState<RefusedChange[]>([]);

  const reload = useCallback(async () => {
    if (!data) return;
    const [nextConflicts, nextRefused] = await Promise.all([
      listConflicts(data.db),
      listRefused(data.db),
    ]);
    setConflicts(nextConflicts);
    setRefused(nextRefused);
    useSyncStatus.setState({ conflicts: nextConflicts.length, refused: nextRefused.length });
  }, [data]);

  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );

  if (!data) return null;
  const { db } = data;

  const act = async (run: () => Promise<void>) => {
    await run();
    data.syncSoon();
    await reload();
  };

  const entryActions = (c: Extract<Conflict, { kind: 'entry' }>): Action[] => {
    const theirs = { label: t('syncIssues.keepTheirs'), run: () => keepServerVersion(db, c.id) };
    if (!c.mine) {
      return [
        { label: t('syncIssues.deleteIt'), run: () => keepMyVersion(db, c.id, randomUUID) },
        { ...theirs, label: t('syncIssues.keepIt'), primary: true },
      ];
    }
    if (!c.server) {
      return [
        {
          label: t('syncIssues.restoreMine'),
          run: () => keepMyVersion(db, c.id, randomUUID),
          primary: true,
        },
        { label: t('syncIssues.dismiss'), run: () => keepServerVersion(db, c.id) },
      ];
    }
    return [
      { label: t('syncIssues.keepBoth'), run: () => keepBoth(db, c.id, randomUUID), primary: true },
      { label: t('syncIssues.keepMine'), run: () => keepMyVersion(db, c.id, randomUUID) },
      theirs,
    ];
  };

  const confirmDiscard = (change: RefusedChange) =>
    Alert.alert(t('syncIssues.discardConfirmTitle'), t('syncIssues.discardConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('syncIssues.discard'),
        style: 'destructive',
        onPress: () => void act(() => discardRefused(db, change.seq)),
      },
    ]);

  const thing = (table: string) =>
    table === 'journal_entries'
      ? t('syncIssues.entryThing')
      : t(`syncIssues.things.${table as 'tags'}`);

  const nothing = conflicts !== null && conflicts.length === 0 && refused.length === 0;

  return (
    <ScreenFrame>
      <BackHeader title={t('syncIssues.title')} />
      {nothing ? (
        <EmptyState message={t('syncIssues.none')} />
      ) : (
        <ScrollView contentContainerClassName="px-5 pb-10">
          {conflicts && conflicts.length > 0 ? (
            <View className="mb-8">
              <SectionTitle>{t('syncIssues.conflictsTitle')}</SectionTitle>
              <Text className="font-body mb-2 text-sm text-muted">
                {t('syncIssues.conflictsHelp')}
              </Text>
              {conflicts.map((c) =>
                c.kind === 'entry' ? (
                  <View key={c.id} className="gap-3 border-b border-border py-4">
                    <View className="flex-row gap-4">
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
                    </View>
                    <View className="flex-row flex-wrap gap-2">
                      {entryActions(c).map((a) => (
                        <ActionButton
                          key={a.label}
                          label={a.label}
                          primary={a.primary}
                          onPress={() => void act(a.run)}
                        />
                      ))}
                    </View>
                  </View>
                ) : (
                  <View key={c.id} className="gap-2 border-b border-border py-4">
                    <Text className="font-body text-base text-text">
                      {t('syncIssues.otherChange', { thing: thing(c.table) })}
                    </Text>
                    <View className="flex-row">
                      <ActionButton
                        label={t('syncIssues.dismiss')}
                        onPress={() => void act(() => keepServerVersion(db, c.id))}
                      />
                    </View>
                  </View>
                ),
              )}
            </View>
          ) : null}

          {refused.length > 0 ? (
            <View>
              <SectionTitle>{t('syncIssues.refusedTitle')}</SectionTitle>
              <Text className="font-body mb-2 text-sm text-muted">
                {t('syncIssues.refusedHelp')}
              </Text>
              {refused.map((change) => (
                <View
                  key={change.seq}
                  className="flex-row items-center gap-3 border-b border-border py-3"
                >
                  <Pressable
                    accessibilityRole={change.entryId ? 'link' : undefined}
                    disabled={!change.entryId}
                    onPress={() => change.entryId && router.push(`/entry/${change.entryId}`)}
                    className="flex-1"
                  >
                    <Text className="font-body text-base text-text">
                      {t(`syncIssues.refused.${change.kind}`, { thing: thing(change.table) })}
                    </Text>
                  </Pressable>
                  <ActionButton
                    label={t('syncIssues.discard')}
                    onPress={() => confirmDiscard(change)}
                  />
                </View>
              ))}
              <View className="mt-4 flex-row">
                <ActionButton
                  primary
                  label={t('syncIssues.retryAll')}
                  onPress={() => void act(() => retryRefused(db))}
                />
              </View>
            </View>
          ) : null}
        </ScrollView>
      )}
    </ScreenFrame>
  );
}
