import { defineMessages } from '../defineMessages'

export const commonMessages = defineMessages({
  en: {
    back: 'Back',
    language: 'Language',
    theme: 'Theme',
    themeLight: 'Light',
    themeDark: 'Dark',
    currency: 'Currency',
    rateNote: '1 USD = ${rate} MXN · {date}',
    rateUnavailable: 'Exchange rate unavailable; showing MXN.',
    sectionError: 'This section could not be shown. Try again, or reload the page if it keeps failing.',
    tryAgain: 'Try again',
  },
  es: {
    back: 'Volver',
    language: 'Idioma',
    theme: 'Tema',
    themeLight: 'Claro',
    themeDark: 'Oscuro',
    currency: 'Moneda',
    rateNote: '1 USD = ${rate} MXN · {date}',
    rateUnavailable: 'Tipo de cambio no disponible; se muestra en MXN.',
    sectionError: 'No se pudo mostrar esta sección. Inténtalo de nuevo o recarga la página si sigue fallando.',
    tryAgain: 'Intentar de nuevo',
  },
})
