import { defineMessages } from '../../i18n/defineMessages'

export const billingMessages = defineMessages({
  en: {
    title: 'Subscription',
    description: 'The plan of this company. Only its Owner sees this screen.',
    status: 'Status',
    statuses: {
      TRIAL: 'Trial',
      ACTIVE: 'Active',
      GRACE: 'Payment overdue',
      READ_ONLY: 'Read-only',
    },
    dates: {
      trialEnds: 'Trial ends',
      trialEnded: 'Trial ended',
      paidUntil: 'Paid until',
      paidEnded: 'Paid month ended',
    },
    daysLeft: 'Days left',
    licensesUsed: 'Licenses used',
    licensesBought: 'Licenses bought',
    licenseHelp: 'Active members, you included, and pending invitations each use one License.',
    price: 'Price per License',
    priceValue: '{price} MXN per month, IVA included',
    error: 'We could not load the subscription.',
  },
  es: {
    title: 'Suscripción',
    description: 'El plan de esta empresa. Solo quien es propietario ve esta pantalla.',
    status: 'Estado',
    statuses: {
      TRIAL: 'Prueba',
      ACTIVE: 'Activa',
      GRACE: 'Pago vencido',
      READ_ONLY: 'Solo lectura',
    },
    dates: {
      trialEnds: 'La prueba termina',
      trialEnded: 'La prueba terminó',
      paidUntil: 'Pagado hasta',
      paidEnded: 'El mes pagado terminó',
    },
    daysLeft: 'Días restantes',
    licensesUsed: 'Licencias en uso',
    licensesBought: 'Licencias contratadas',
    licenseHelp: 'Cada miembro activo, incluyéndote, y cada invitación pendiente usa una Licencia.',
    price: 'Precio por Licencia',
    priceValue: '{price} MXN al mes, IVA incluido',
    error: 'No pudimos cargar la suscripción.',
  },
})
