import { z } from 'zod'
import { formatMessage } from '../../i18n/format'
import { intlLocales, type Locale } from '../../i18n/locale'
import { ApiError } from '../../lib/http'
import type { MyAccess, RoleRef } from '../permissions/can'
import type { Subscription } from './billingApi'

export type BillingDate = { kind: 'trialEnds' | 'trialEnded' | 'paidUntil' | 'paidEnded'; on: string }

/**
 * The number a month paid ahead brings, when it differs from the one in force. A lower one is `capped`: the server
 * already lets no more than that many people hold a License.
 */
export function upcomingChange({ licenses, upcomingLicenses, upcomingFrom }: Subscription) {
  if (upcomingLicenses === null || upcomingFrom === null) return null
  return { licenses: upcomingLicenses, from: upcomingFrom, capped: upcomingLicenses < licenses }
}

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

/** Who reads the read-only notice: the Owner can pay, everyone else can only be told why nothing saves. */
export function readOnlyBanner(access: MyAccess | null): 'owner' | 'member' | null {
  if (access?.subscriptionStatus !== 'READ_ONLY') return null
  return seesBilling(access.role) ? 'owner' : 'member'
}

/** When the Owner starts being warned that the Trial or paid month ends; the reminder email uses the same. */
const WARNING_DAYS = 3

/** The days come only to the Owner, and only while nothing already paid follows the running Trial or month. */
export function endingSoonBanner(access: MyAccess | null): { kind: 'trial' | 'month'; days: number } | null {
  const days = access?.subscriptionEndsInDays
  if (days == null || days > WARNING_DAYS) return null
  return { kind: access?.subscriptionStatus === 'TRIAL' ? 'trial' : 'month', days }
}

/** The most Licenses the backend takes in one request. */
const MAX_LICENSES = 10_000

export type PaymentValidationMessages = { whole: string; belowUsed: string; max: string }

function licenseNumber(atLeast: number, messages: PaymentValidationMessages) {
  return z.string().superRefine((value, context) => {
    const licenses = Number(value)
    const message = !Number.isInteger(licenses) || licenses < 1
      ? messages.whole
      : licenses > MAX_LICENSES
        ? messages.max
        : licenses < atLeast
          ? formatMessage(messages.belowUsed, { used: String(atLeast) })
          : null
    if (message) context.addIssue({ code: 'custom', message })
  })
}

export function makePaymentRequestSchema(licensesUsed: number, messages: PaymentValidationMessages) {
  return z.object({ licenses: licenseNumber(licensesUsed, messages) })
}

/** Licenses on top of the bought ones, so those in use do not matter. */
export function makeExtraLicensesSchema(messages: PaymentValidationMessages) {
  return z.object({ added: licenseNumber(1, messages) })
}

/** Extra Licenses are sold only during a paid month. */
export function offersExtraLicenses({ status }: Subscription): boolean {
  return status === 'ACTIVE'
}

/** A pending request for extra Licenses whose paid month ended: it can no longer be confirmed. */
export function extraPaymentLapsed({ status, pendingRequest }: Subscription): boolean {
  return pendingRequest?.type === 'EXTRA_LICENSES' && status !== 'ACTIVE'
}

/** What the form starts with: the Licenses last paid for, or those in use when that is more. */
export function suggestedLicenses({ licenses, upcomingLicenses, licensesUsed }: Subscription): number {
  return Math.max(upcomingLicenses ?? licenses, licensesUsed, 1)
}

export type PaymentErrorKind =
  | 'belowUsed'
  | 'pending'
  | 'notPending'
  | 'extraNotAvailable'
  | 'notConfigured'
  | 'generic'

const errorKinds: Record<string, PaymentErrorKind> = {
  LICENSES_BELOW_USED: 'belowUsed',
  PAYMENT_REQUEST_PENDING: 'pending',
  PAYMENT_REQUEST_NOT_PENDING: 'notPending',
  EXTRA_LICENSES_NOT_AVAILABLE: 'extraNotAvailable',
  PAYMENT_DETAILS_NOT_CONFIGURED: 'notConfigured',
}

/** Which message to show when creating or cancelling a request fails. */
export function paymentErrorKind(error: unknown): PaymentErrorKind {
  return (error instanceof ApiError && error.code ? errorKinds[error.code] : undefined) ?? 'generic'
}
