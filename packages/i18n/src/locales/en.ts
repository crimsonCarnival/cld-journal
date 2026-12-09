// English is the reference locale: its shape defines the key set every other
// locale must match (enforced by the `Resource` type in es.ts).
export const en = {
  common: {
    appName: 'Journal',
    cancel: 'Cancel',
    save: 'Save',
    delete: 'Delete',
    retry: 'Try again',
    loading: 'Loading…',
  },
  tabs: {
    home: 'Home',
    journal: 'Journal',
    calendar: 'Calendar',
    search: 'Search',
    settings: 'Settings',
  },
  home: {
    newEntry: 'New entry',
    today: 'Today',
    recent: 'Recent',
    emptyToday: 'Nothing written today yet.',
    emptyRecent: 'Your entries will appear here.',
  },
  editor: {
    placeholder: 'Start writing…',
    close: 'Close',
  },
  journal: {
    empty: 'No entries yet. Start with a few lines about your day.',
  },
  calendar: {
    entryCount_one: '{{count}} entry',
    entryCount_other: '{{count}} entries',
  },
  search: {
    placeholder: 'Search your journal',
    empty: 'No entries match your search.',
  },
  settings: {
    appearance: 'Appearance',
    language: 'Language',
    theme: {
      label: 'Theme',
      system: 'System',
      light: 'Light',
      dark: 'Dark',
    },
    languageOption: {
      system: 'System',
      en: 'English',
      es: 'Español',
    },
  },
  mood: {
    label: 'Mood',
    very_negative: 'Very negative',
    negative: 'Negative',
    neutral: 'Neutral',
    positive: 'Positive',
    very_positive: 'Very positive',
  },
  emotion: {
    happy: 'Happy',
    calm: 'Calm',
    grateful: 'Grateful',
    excited: 'Excited',
    hopeful: 'Hopeful',
    sad: 'Sad',
    anxious: 'Anxious',
    angry: 'Angry',
    frustrated: 'Frustrated',
    lonely: 'Lonely',
    tired: 'Tired',
    confused: 'Confused',
    reflective: 'Reflective',
  },
  errors: {
    network: 'You appear to be offline. Your changes are saved on this device.',
    unexpected: 'Something went wrong. Please try again.',
    sessionExpired: 'Your session has expired. Please sign in again.',
  },
};

type DeepString<T> = { [K in keyof T]: T[K] extends string ? string : DeepString<T[K]> };
export type Resource = DeepString<typeof en>;
