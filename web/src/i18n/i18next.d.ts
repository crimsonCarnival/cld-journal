// Makes t('...') keys type-checked against the English resource shape.
import type { resources } from '@journal/i18n';

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation';
    resources: (typeof resources)['en'];
  }
}
