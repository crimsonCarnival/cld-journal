import type { Resource } from './en';

export const es: Resource = {
  common: {
    appName: 'Diario',
    cancel: 'Cancelar',
    save: 'Guardar',
    delete: 'Eliminar',
    retry: 'Reintentar',
    loading: 'Cargando…',
  },
  tabs: {
    home: 'Inicio',
    journal: 'Diario',
    calendar: 'Calendario',
    search: 'Buscar',
    settings: 'Ajustes',
  },
  home: {
    newEntry: 'Nueva entrada',
    today: 'Hoy',
    recent: 'Recientes',
    emptyToday: 'Aún no has escrito nada hoy.',
    emptyRecent: 'Tus entradas aparecerán aquí.',
  },
  editor: {
    placeholder: 'Empieza a escribir…',
    close: 'Cerrar',
  },
  journal: {
    empty: 'Todavía no hay entradas. Empieza con unas líneas sobre tu día.',
  },
  calendar: {
    entryCount_one: '{{count}} entrada',
    entryCount_other: '{{count}} entradas',
  },
  search: {
    placeholder: 'Buscar en tu diario',
    empty: 'Ninguna entrada coincide con tu búsqueda.',
  },
  settings: {
    appearance: 'Apariencia',
    language: 'Idioma',
    theme: {
      label: 'Tema',
      system: 'Sistema',
      light: 'Claro',
      dark: 'Oscuro',
    },
    languageOption: {
      system: 'Sistema',
      en: 'English',
      es: 'Español',
    },
  },
  mood: {
    label: 'Estado de ánimo',
    very_negative: 'Muy negativo',
    negative: 'Negativo',
    neutral: 'Neutral',
    positive: 'Positivo',
    very_positive: 'Muy positivo',
  },
  emotion: {
    happy: 'Feliz',
    calm: 'Tranquilo/a',
    grateful: 'Agradecido/a',
    excited: 'Entusiasmado/a',
    hopeful: 'Esperanzado/a',
    sad: 'Triste',
    anxious: 'Ansioso/a',
    angry: 'Enojado/a',
    frustrated: 'Frustrado/a',
    lonely: 'Solo/a',
    tired: 'Cansado/a',
    confused: 'Confundido/a',
    reflective: 'Reflexivo/a',
  },
  errors: {
    network: 'Parece que no tienes conexión. Tus cambios están guardados en este dispositivo.',
    unexpected: 'Algo salió mal. Inténtalo de nuevo.',
    sessionExpired: 'Tu sesión ha expirado. Vuelve a iniciar sesión.',
  },
};
