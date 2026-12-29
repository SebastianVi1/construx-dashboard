import { z } from 'zod'
import { ApiError } from '../../lib/http'
import type { CurrentUser } from '../auth/schemas'
import type { AdminActivity, AdminCompany, DateChange } from './adminApi'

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

export const companyFilters = ['ALL', 'TRIAL', 'ACTIVE', 'GRACE', 'READ_ONLY', 'DELETED'] as const
export type CompanyFilter = (typeof companyFilters)[number]

/** Deleted companies show only under their own filter. */
export function matchesFilter(company: AdminCompany, filter: CompanyFilter): boolean {
  if (filter === 'DELETED') return company.deleted
  return !company.deleted && (filter === 'ALL' || company.status === filter)
}

/** Whether every typed word is in the company's name or its Owner's name or email; accents and case do not matter. */
export function matchesSearch(company: AdminCompany, search: string): boolean {
  const text = plain(`${company.name} ${company.ownerName ?? ''} ${company.ownerEmail}`)
  return plain(search).split(/\s+/).every((word) => text.includes(word))
}

function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export const companySorts = ['name', 'licensesUsed', 'trialEndsOn', 'paidUntil'] as const
export type CompanySort = { by: (typeof companySorts)[number]; descending: boolean }

/** `-paidUntil` in the address means last paid first; anything unknown is by name. */
export function parseSort(value: string | null): CompanySort {
  const descending = value?.startsWith('-') ?? false
  const by = companySorts.find((sort) => sort === (descending ? value?.slice(1) : value))
  return by ? { by, descending } : { by: 'name', descending: false }
}

/** Companies without the value sorted by stay last in both directions. */
export function sortCompanies(companies: AdminCompany[], { by, descending }: CompanySort): AdminCompany[] {
  const direction = descending ? -1 : 1
  return companies.toSorted((a, b) => {
    const left = a[by]
    const right = b[by]
    if (left === null || right === null) return left === right ? a.name.localeCompare(b.name) : left === null ? 1 : -1
    const order =
      typeof left === 'number' && typeof right === 'number' ? left - right : String(left).localeCompare(String(right))
    return order === 0 ? a.name.localeCompare(b.name) : order * direction
  })
}

/** One of `allowed`, or `fallback` for a missing or hand-typed value. */
export function oneOf<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.find((option) => option === value) ?? fallback
}

/** The address counts pages from 1, the API from 0. */
export function pageIndex(value: string | null): number {
  const page = Number(value)
  return Number.isInteger(page) && page > 1 ? page - 1 : 0
}

export const changeFields = ['status', 'licenses', 'trialEndsOn', 'paidUntil', 'openSessions'] as const
export type ActivityChange = { field: (typeof changeFields)[number]; before: Value; after: Value }
type Value = string | number | null

/** What the action changed, in a fixed order; fields that stayed the same and nested records are left out. */
export function activityChanges({ before, after }: Pick<AdminActivity, 'before' | 'after'>): ActivityChange[] {
  if (!before || !after) return []
  const value = (state: Record<string, unknown>, field: string): Value => {
    const found = state[field]
    return typeof found === 'string' || typeof found === 'number' ? found : null
  }
  return changeFields
    .map((field) => ({ field, before: value(before, field), after: value(after, field) }))
    .filter((change) => change.before !== change.after)
}

export type AccountErrorKind = 'platformAdmin' | 'verified' | 'generic'

export function accountErrorKind(error: unknown): AccountErrorKind {
  const code = error instanceof ApiError ? error.code : undefined
  if (code === 'ACCOUNT_IS_PLATFORM_ADMIN') return 'platformAdmin'
  return code === 'EMAIL_ALREADY_VERIFIED' ? 'verified' : 'generic'
}
