import { intlLocales, type Locale } from '../../i18n/locale'
import type { RoleRef } from '../permissions/can'
import type { Subscription } from './billingApi'

export type BillingDate = { kind: 'trialEnds' | 'trialEnded' | 'paidUntil' | 'paidEnded'; on: string }

/** Which date the screen shows for a status, and the days left while there are any. */
export function billingView({ status, trialEndsOn, paidUntil, daysLeft }: Subscription): {
  date: BillingDate | null
  daysLeft: number | null
} {
  const date = (kind: BillingDate['kind'], on: string | null) => (on ? { kind, on } : null)
  if (status === 'TRIAL') return { date: date('trialEnds', trialEndsOn), daysLeft }
  if (status === 'READ_ONLY') {
    return { date: date('paidEnded', paidUntil) ?? date('trialEnded', trialEndsOn), daysLeft }
  }
  return { date: date('paidUntil', paidUntil), daysLeft }
}

/** A `YYYY-MM-DD` day as written, never shifted into the browser's time zone. */
export function formatDay(day: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocales[locale], { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(day))
}

/** Only the Owner sees billing; the server refuses everyone else. */
export function seesBilling(role: RoleRef | null | undefined): boolean {
  return role?.code === 'OWNER'
}
