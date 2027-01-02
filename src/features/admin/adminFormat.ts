import { formatMoney } from '../../currency/money'
import { formatMessage, intlLocales, type Locale, type Messages } from '../../i18n'
import { formatDay } from '../billing/billingRules'
import type { ActivityChange } from './adminRules'
import type { AdminActivity } from './adminApi'

/** Billing is in pesos whatever currency the account menu shows. */
export const pesos = (amount: number) => `${formatMoney(amount, 'MXN', null)} MXN`

/** The day of a moment, in the reader's time zone. */
export function momentDay(moment: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocales[locale], { dateStyle: 'medium' }).format(new Date(moment))
}

export function weekLabels(start: string, locale: Locale, m: Messages): { short: string; long: string } {
  const short = new Intl.DateTimeFormat(intlLocales[locale], { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return { short: short.format(new Date(start)), long: formatMessage(m.admin.overview.weekOf, { date: formatDay(start, locale) }) }
}

/** `month` is YYYY-MM. */
export function monthLabels(month: string, locale: Locale): { short: string; long: string } {
  const date = new Date(`${month}-01`)
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(intlLocales[locale], { ...options, timeZone: 'UTC' }).format(date)
  return { short: format({ month: 'short' }), long: format({ month: 'long', year: 'numeric' }) }
}

const fieldValue = (field: ActivityChange['field'], value: string | number | null, locale: Locale, m: Messages) => {
  if (value === null) return m.admin.activity.nothing
  if (field === 'trialEndsOn' || field === 'paidUntil') return formatDay(String(value), locale)
  if (field !== 'status') return String(value)
  const names: Record<string, string> = {
    ...m.admin.paymentStatuses,
    ACTIVE: m.admin.activity.enabled,
    DISABLED: m.admin.states.DISABLED,
  }
  return names[value] ?? String(value)
}

/** e.g. "Paid until: May 2, 2030 → Jun 2, 2030". */
export function changeText({ field, before, after }: ActivityChange, locale: Locale, m: Messages): string {
  return formatMessage(m.admin.activity.change, {
    field: m.admin.activity.fields[field],
    before: fieldValue(field, before, locale, m),
    after: fieldValue(field, after, locale, m),
  })
}

export function actionText(activity: AdminActivity, m: Messages): string {
  const names: Record<string, string> = m.admin.activity.actions
  return names[activity.action] ?? activity.action
}
