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
    titlePlaceholder: 'Title',
    close: 'Close',
    favorite: 'Add to favorites',
    unfavorite: 'Remove from favorites',
    moveToTrash: 'Move to trash',
    droppedContent: 'Some formatting from a newer app version could not be shown and was removed.',
    notFound: 'This entry no longer exists.',
    status: {
      idle: '',
      dirty: 'Editing…',
      saving: 'Saving…',
      saved: 'Saved on this device',
      failed: 'Could not save. Your text is still here; it will retry.',
    },
    toolbar: {
      bold: 'Bold',
      italic: 'Italic',
      underline: 'Underline',
      strike: 'Strikethrough',
      code: 'Code',
      taskList: 'Checklist',
      link: 'Link',
      heading: 'Heading',
      quote: 'Quote',
      orderedList: 'Numbered list',
      bulletList: 'Bulleted list',
      indent: 'Indent',
      outdent: 'Outdent',
      undo: 'Undo',
      redo: 'Redo',
    },
  },
  journal: {
    empty: 'No entries yet. Start with a few lines about your day.',
    untitled: 'Untitled',
    favorite: 'Favorite',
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
    account: 'Account',
    syncNow: 'Sync now',
    lastSynced: 'Last synced {{time}}',
    neverSynced: 'Not synced yet',
    unsynced_one: '{{count}} change waiting to sync',
    unsynced_other: '{{count}} changes waiting to sync',
    syncStatus: {
      idle: 'Up to date',
      syncing: 'Syncing…',
      offline: 'Offline. Changes are saved on this device.',
      error: 'Sync failed. It will try again automatically.',
    },
    signOutConfirm: {
      title: 'Sign out?',
      body_one:
        '{{count}} change has not synced yet. Signing out deletes it from this device and it will be lost.',
      body_other:
        '{{count}} changes have not synced yet. Signing out deletes them from this device and they will be lost.',
      confirm: 'Sign out anyway',
    },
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
  auth: {
    email: 'Email',
    password: 'Password',
    newPassword: 'New password',
    passwordHint: 'At least 8 characters.',
    signIn: {
      title: 'Sign in',
      submit: 'Sign in',
      forgot: 'Forgot your password?',
      toSignUp: 'Create an account',
    },
    signUp: {
      title: 'Create an account',
      submit: 'Create account',
      toSignIn: 'I already have an account',
    },
    forgot: {
      title: 'Reset your password',
      body: 'Enter your email and we will send you a link to choose a new password.',
      submit: 'Send link',
    },
    checkEmail: {
      title: 'Check your email',
      signUp:
        'We sent a confirmation link to {{email}}. Open it on this device to finish creating your account.',
      reset:
        'If an account exists for {{email}}, we sent a link to reset the password. Open it on this device.',
    },
    reset: {
      title: 'Choose a new password',
      submit: 'Save password',
    },
    callback: {
      working: 'Signing you in…',
      failed:
        'This link has expired or was opened on a different device. If you just confirmed your email, you can sign in now.',
    },
    backToSignIn: 'Back to sign in',
    signOut: 'Sign out',
    validation: {
      email: 'Enter a valid email address.',
      passwordLength: 'Use at least 8 characters.',
      required: 'This field is required.',
    },
    errors: {
      invalidCredentials: 'Email or password is incorrect.',
      emailNotConfirmed: 'Confirm your email first. Check your inbox for the link.',
      weakPassword: 'Choose a stronger password.',
      samePassword: 'The new password must be different from the old one.',
      rateLimited: 'Too many attempts. Wait a minute and try again.',
    },
  },
  errors: {
    network: 'You appear to be offline. Your changes are saved on this device.',
    serverUnavailable: 'The server is not responding right now. Please try again in a few minutes.',
    unexpected: 'Something went wrong. Please try again.',
    sessionExpired: 'Your session has expired. Please sign in again.',
  },
};

type DeepString<T> = { [K in keyof T]: T[K] extends string ? string : DeepString<T[K]> };
export type Resource = DeepString<typeof en>;
