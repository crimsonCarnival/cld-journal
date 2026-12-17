type Dated = { entryDate: string };

export type DaySection<T extends Dated> = { date: string; data: T[] };

/** Consecutive entries of the same local day become one section (mobile's journal list). */
export function groupByDay<T extends Dated>(entries: T[]): DaySection<T>[] {
  const sections: DaySection<T>[] = [];
  for (const entry of entries) {
    const last = sections.at(-1);
    if (last && last.date === entry.entryDate) last.data.push(entry);
    else sections.push({ date: entry.entryDate, data: [entry] });
  }
  return sections;
}
