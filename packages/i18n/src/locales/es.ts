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
    account: 'Cuenta',
    syncNow: 'Sincronizar ahora',
    lastSynced: 'Última sincronización: {{time}}',
    neverSynced: 'Aún sin sincronizar',
    unsynced_one: '{{count}} cambio pendiente de sincronizar',
    unsynced_other: '{{count}} cambios pendientes de sincronizar',
    syncStatus: {
      idle: 'Al día',
      syncing: 'Sincronizando…',
      offline: 'Sin conexión. Los cambios se guardan en este dispositivo.',
      error: 'La sincronización falló. Se reintentará automáticamente.',
    },
    signOutConfirm: {
      title: '¿Cerrar sesión?',
      body_one:
        '{{count}} cambio aún no se ha sincronizado. Al cerrar sesión se borra de este dispositivo y se perderá.',
      body_other:
        '{{count}} cambios aún no se han sincronizado. Al cerrar sesión se borran de este dispositivo y se perderán.',
      confirm: 'Cerrar sesión de todos modos',
    },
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
  auth: {
    email: 'Correo electrónico',
    password: 'Contraseña',
    newPassword: 'Nueva contraseña',
    passwordHint: 'Al menos 8 caracteres.',
    signIn: {
      title: 'Iniciar sesión',
      submit: 'Iniciar sesión',
      forgot: '¿Olvidaste tu contraseña?',
      toSignUp: 'Crear una cuenta',
    },
    signUp: {
      title: 'Crear una cuenta',
      submit: 'Crear cuenta',
      toSignIn: 'Ya tengo una cuenta',
    },
    forgot: {
      title: 'Restablecer contraseña',
      body: 'Escribe tu correo y te enviaremos un enlace para elegir una nueva contraseña.',
      submit: 'Enviar enlace',
    },
    checkEmail: {
      title: 'Revisa tu correo',
      signUp:
        'Enviamos un enlace de confirmación a {{email}}. Ábrelo en este dispositivo para terminar de crear tu cuenta.',
      reset:
        'Si existe una cuenta para {{email}}, enviamos un enlace para restablecer la contraseña. Ábrelo en este dispositivo.',
    },
    reset: {
      title: 'Elige una nueva contraseña',
      submit: 'Guardar contraseña',
    },
    callback: {
      working: 'Iniciando sesión…',
      failed:
        'Este enlace expiró o se abrió en otro dispositivo. Si acabas de confirmar tu correo, ya puedes iniciar sesión.',
    },
    backToSignIn: 'Volver a iniciar sesión',
    signOut: 'Cerrar sesión',
    validation: {
      email: 'Escribe un correo electrónico válido.',
      passwordLength: 'Usa al menos 8 caracteres.',
      required: 'Este campo es obligatorio.',
    },
    errors: {
      invalidCredentials: 'El correo o la contraseña no son correctos.',
      emailNotConfirmed: 'Primero confirma tu correo. Busca el enlace en tu bandeja de entrada.',
      weakPassword: 'Elige una contraseña más segura.',
      samePassword: 'La nueva contraseña debe ser distinta de la anterior.',
      rateLimited: 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.',
    },
  },
  errors: {
    network: 'Parece que no tienes conexión. Tus cambios están guardados en este dispositivo.',
    unexpected: 'Algo salió mal. Inténtalo de nuevo.',
    sessionExpired: 'Tu sesión ha expirado. Vuelve a iniciar sesión.',
  },
};
