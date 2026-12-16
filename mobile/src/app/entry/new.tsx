import { isIsoDate, localDateOf, zonedTimeToUtc } from '@journal/core';
import { randomUUID } from 'expo-crypto';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { EntryEditor } from '@/components/entry-editor';
import { deviceTimeZone } from '@/lib/format';
import { useData } from '@/services/data-provider';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * When the entry is about: now, or (from the calendar) the chosen day at the
 * current time of day. Assumption: writing about yesterday at 21:30 means
 * yesterday 21:30.
 */
function journalAtFor(date: string | undefined): string {
  const now = new Date();
  const zone = deviceTimeZone();
  if (!date || !isIsoDate(date) || date === localDateOf(now, zone)) return now.toISOString();
  return zonedTimeToUtc(
    date,
    `${pad(now.getHours())}:${pad(now.getMinutes())}`,
    zone,
  ).toISOString();
}

export default function NewEntryScreen() {
  const data = useData();
  const { date } = useLocalSearchParams<{ date?: string }>();
  // Generated on the device so the entry can be created and edited offline.
  const [id] = useState(() => randomUUID());
  const [journalAt] = useState(() => journalAtFor(date));

  if (!data) return null;
  return (
    <EntryEditor
      db={data.db}
      syncSoon={data.syncSoon}
      entryId={id}
      initial={null}
      journalAt={journalAt}
    />
  );
}
