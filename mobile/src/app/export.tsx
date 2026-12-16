import { buildExport, exportMarkdown, MOOD_KEYS, type MoodLevel } from '@journal/core';
import { Directory } from 'expo-file-system';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';

import { BackHeader, ScreenFrame } from '@/components/screen';
import { localFile } from '@/services/attachment-files';
import { useData } from '@/services/data-provider';
import { localNamesById } from '@/storage/attachments';
import { collectExport } from '@/storage/export';
import { useTheme } from '@/theme/theme-provider';

type Result = { entries: number; skipped: number } | 'failed' | null;

/** Writes the journal into a folder the user picks; nothing is uploaded anywhere. */
export default function ExportScreen() {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const data = useData();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>(null);

  const run = async () => {
    if (!data) return;
    setResult(null);
    let folder: Directory;
    try {
      folder = await Directory.pickDirectoryAsync();
    } catch {
      return; // cancelled
    }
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

      const stamp = exportedAt.slice(0, 10);
      const target = folder.createDirectory(`journal-export-${stamp}-${Date.now() % 100000}`);
      await target
        .createFile('journal.json', 'application/json')
        .write(JSON.stringify(journal, null, 2));
      await target.createFile('journal.md', 'text/markdown').write(markdown);

      // Files stored on this device go along, named by attachment id so the
      // JSON can point to them. Files never downloaded here are reported.
      let skipped = 0;
      const files = journal.entries.flatMap((e) => e.attachments);
      const localNames = await localNamesById(data.db);
      const filesDir = files.length > 0 ? target.createDirectory('files') : null;
      for (const file of files) {
        const name = localNames.get(file.id);
        const source = name ? localFile(data.userId, name) : null;
        if (!filesDir || !source?.exists) {
          skipped++;
          continue;
        }
        try {
          const copy = filesDir.createFile(`${file.id}${source.extension}`, file.mimeType);
          await copy.write(await source.bytes());
        } catch {
          skipped++;
        }
      }
      setResult({ entries: journal.entries.length, skipped });
    } catch {
      setResult('failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenFrame>
      <BackHeader title={t('exportScreen.title')} />
      <ScrollView contentContainerClassName="gap-4 px-5 pb-10">
        <Text className="font-body text-base text-text">{t('exportScreen.body')}</Text>
        <Text className="font-body text-base text-danger">{t('exportScreen.warning')}</Text>
        <Text className="font-body text-sm text-muted">{t('exportScreen.notBackup')}</Text>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void run()}
          className="min-h-14 flex-row items-center justify-center gap-3 rounded-full bg-accent px-6 active:opacity-80"
        >
          {busy ? <ActivityIndicator color={colors.onAccent} /> : null}
          <Text className="font-label text-lg text-on-accent">
            {t(busy ? 'exportScreen.working' : 'exportScreen.choose')}
          </Text>
        </Pressable>
        <View accessibilityLiveRegion="polite">
          {result === 'failed' ? (
            <Text className="font-body text-base text-danger">{t('exportScreen.failed')}</Text>
          ) : result ? (
            <>
              <Text className="font-body text-base text-text">
                {t('exportScreen.done', { count: result.entries })}
              </Text>
              {result.skipped > 0 ? (
                <Text className="font-body text-sm text-muted">
                  {t('exportScreen.filesSkipped', { count: result.skipped })}
                </Text>
              ) : null}
            </>
          ) : null}
        </View>
      </ScrollView>
    </ScreenFrame>
  );
}
