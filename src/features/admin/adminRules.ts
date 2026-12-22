import { z } from 'zod'
import { ApiError } from '../../lib/http'
import type { CurrentUser } from '../auth/schemas'
import type { AdminCompany, DateChange } from './adminApi'

/** Whether to link and show `/admin`; the server answers 404 to everyone else. */
export function seesAdmin(user: CurrentUser | null): boolean {
  return user?.platformAdmin === true
}

type Dates = Pick<AdminCompany, 'trialEndsOn' | 'paidUntil'>

/** The dates that differ from the Company's, or null when none do. A date cannot be removed, only replaced. */
export function dateChange(current: Dates, typed: { trialEndsOn: string; paidUntil: string }): DateChange | null {
  const change: DateChange = {}
  if (typed.trialEndsOn && typed.trialEndsOn !== current.trialEndsOn) change.trialEndsOn = typed.trialEndsOn
  if (typed.paidUntil && typed.paidUntil !== current.paidUntil) change.paidUntil = typed.paidUntil
  return Object.keys(change).length ? change : null
}

export function makeDateChangeSchema(current: Dates, unchanged: string) {
  return z.object({ trialEndsOn: z.string(), paidUntil: z.string() }).superRefine((values, context) => {
    if (!dateChange(current, values)) context.addIssue({ code: 'custom', path: ['trialEndsOn'], message: unchanged })
  })
}

export type ResolveErrorKind = 'notPending' | 'lapsed' | 'belowUsed' | 'generic'

export function resolveErrorKind(error: unknown): ResolveErrorKind {
  const code = error instanceof ApiError ? error.code : undefined
  if (code === 'PAYMENT_REQUEST_LAPSED') return 'lapsed'
  if (code === 'LICENSES_BELOW_USED') return 'belowUsed'
  return code === 'PAYMENT_REQUEST_NOT_PENDING' ? 'notPending' : 'generic'
}
