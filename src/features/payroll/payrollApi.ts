import { z } from 'zod'
import { ApiError, deleteJson, getJson, sendJson } from '../../lib/http'
import { organizationPath } from '../../lib/apiPaths'
import { personSchema } from '../people/personSchema'

/** What a list shows of a person's bank details: never the full card number (payroll contract). */
export const bankSummarySchema = z.object({
  holderName: z.string(),
  bankName: z.string(),
  cardLast4: z.string(),
  updatedAt: z.string(),
})

export type BankSummary = z.infer<typeof bankSummarySchema>

export const payrollPersonSchema = personSchema.extend({
  membershipId: z.string().min(1),
  /** Null for a person without bank details yet. */
  bank: bankSummarySchema.nullable().default(null),
})

export type PayrollPerson = z.infer<typeof payrollPersonSchema>

/** Counts cover every active member; `people` is whatever the query and the missing flag left. */
export const payrollListSchema = z.object({
  total: z.number(),
  withDetails: z.number(),
  missing: z.number(),
  people: z.array(payrollPersonSchema),
})

export type PayrollList = z.infer<typeof payrollListSchema>

const revealedSchema = z.object({ cardNumber: z.string() })

/** `cardNumber` may be empty only when the person already has one: the server keeps it. */
export type BankDraft = { holderName: string; bankName: string; cardNumber: string }

function peoplePath(organizationId: string, membershipId?: string): string {
  const base = `${organizationPath(organizationId)}/payroll/people`
  return membershipId ? `${base}/${encodeURIComponent(membershipId)}/bank-details` : base
}

/** Every active member with masked bank details (needs VIEW_PAYROLL_DATA). The screen filters locally. */
export function listPayrollPeople(organizationId: string): Promise<PayrollList> {
  return getJson(peoplePath(organizationId), payrollListSchema)
}

/** The full card number of one person, to copy when paying. Every call is audited on the server. */
export async function revealCardNumber(organizationId: string, membershipId: string): Promise<string> {
  const revealed = await getJson(`${peoplePath(organizationId, membershipId)}/reveal`, revealedSchema)
  return revealed.cardNumber
}

/** Creates or replaces a person's details (needs MANAGE_PAYROLL_DATA). Returns the refreshed row. */
export function saveBankDetails(organizationId: string, membershipId: string, draft: BankDraft): Promise<PayrollPerson> {
  const body: Record<string, string> = { holderName: draft.holderName.trim(), bankName: draft.bankName.trim() }
  if (draft.cardNumber.trim()) body.cardNumber = draft.cardNumber.replace(/[\s-]/g, '')
  return sendJson('put', peoplePath(organizationId, membershipId), body, 200, payrollPersonSchema)
}

export function removeBankDetails(organizationId: string, membershipId: string): Promise<void> {
  return deleteJson(peoplePath(organizationId, membershipId))
}

export type PayrollErrorKind = 'invalid' | 'forbidden' | 'notFound' | 'session' | 'generic'

export function payrollErrorKind(error: unknown): PayrollErrorKind {
  if (!(error instanceof ApiError)) return 'generic'
  if (error.status === 400) return 'invalid'
  if (error.status === 401) return 'session'
  if (error.status === 403) return 'forbidden'
  if (error.status === 404) return 'notFound'
  return 'generic'
}
