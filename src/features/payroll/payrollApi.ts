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

/** A company member, or an external person with no account and no team (ADR 0017). */
export const personKinds = ['MEMBER', 'EXTERNAL'] as const

export type PersonKind = (typeof personKinds)[number]

/**
 * One person of the payroll. `id` is the membership id of a member or the id of an external person, and is what
 * every payroll path takes. Position and phone only exist for external people.
 */
export const payrollPersonSchema = personSchema.extend({
  id: z.string().min(1),
  kind: z.enum(personKinds),
  membershipId: z.string().nullable().default(null),
  position: z.string().nullable().default(null),
  phoneNumber: z.string().nullable().default(null),
  /** The payroll flag: Inactive people stay listed but are not pending. */
  active: z.boolean().default(true),
  /** When they were marked as paid in the current round; null while not paid. */
  paidAt: z.string().nullable().default(null),
  /** Null for a person without bank details yet. */
  bank: bankSummarySchema.nullable().default(null),
})

export type PayrollPerson = z.infer<typeof payrollPersonSchema>

/**
 * Counts cover everyone; `paid`, `unpaid`, `withDetails` and `missing` cover Active people only. `people` is
 * whatever the query and the filters left.
 */
export const payrollListSchema = z.object({
  total: z.number(),
  active: z.number().default(0),
  inactive: z.number().default(0),
  paid: z.number().default(0),
  unpaid: z.number().default(0),
  withDetails: z.number(),
  missing: z.number(),
  people: z.array(payrollPersonSchema),
})

export type PayrollList = z.infer<typeof payrollListSchema>

const revealedSchema = z.object({ cardNumber: z.string() })

/** `cardNumber` may be empty only when the person already has one: the server keeps it. */
export type BankDraft = { holderName: string; bankName: string; cardNumber: string }

/** An external person to add, or the values of one being edited; an empty position or phone clears it. */
export type PersonDraft = { fullName: string; position: string; phoneNumber: string }

function peoplePath(organizationId: string, personId?: string): string {
  const base = `${organizationPath(organizationId)}/payroll/people`
  return personId ? `${base}/${encodeURIComponent(personId)}` : base
}

/** Everyone in the payroll with masked bank details (needs VIEW_PAYROLL_DATA). The screen filters locally. */
export function listPayrollPeople(organizationId: string): Promise<PayrollList> {
  return getJson(peoplePath(organizationId), payrollListSchema)
}

/** Adds someone to pay who is not in the company team (needs MANAGE_PAYROLL_DATA). */
export function createPayrollPerson(organizationId: string, draft: PersonDraft): Promise<PayrollPerson> {
  return sendJson('post', peoplePath(organizationId), personBody(draft), 201, payrollPersonSchema)
}

/** Edits an external person (name, position, phone). A company member's name comes from their profile. */
export function updatePayrollPerson(organizationId: string, personId: string, draft: PersonDraft): Promise<PayrollPerson> {
  return sendJson('patch', peoplePath(organizationId, personId), personBody(draft), 200, payrollPersonSchema)
}

/** Marks any person Active or Inactive in the payroll; it never touches a member's access to the company. */
export function setPayrollActive(organizationId: string, personId: string, active: boolean): Promise<PayrollPerson> {
  return sendJson('patch', peoplePath(organizationId, personId), { active }, 200, payrollPersonSchema)
}

/** Marks a person as paid or not paid in the current round (needs MANAGE_PAYROLL_DATA and an Active person). */
export function setPayrollPaid(organizationId: string, personId: string, paid: boolean): Promise<PayrollPerson> {
  return sendJson('patch', peoplePath(organizationId, personId), { paid }, 200, payrollPersonSchema)
}

const resetSchema = z.object({ cleared: z.number() })

/** Starts the next round: everyone goes back to not paid. Returns how many were paid. */
export async function resetPayrollPaid(organizationId: string): Promise<number> {
  const result = await sendJson('post', `${organizationPath(organizationId)}/payroll/paid/reset`, {}, 200, resetSchema)
  return result.cleared
}

/** Removes an external person and their bank details. Members are marked Inactive instead. */
export function removePayrollPerson(organizationId: string, personId: string): Promise<void> {
  return deleteJson(peoplePath(organizationId, personId))
}

function personBody(draft: PersonDraft): Record<string, string> {
  return {
    fullName: draft.fullName.trim(),
    position: draft.position.trim(),
    phoneNumber: draft.phoneNumber.replace(/[\s\-()]/g, ''),
  }
}

/** The full card number of one person, to copy when paying. Every call is audited on the server. */
export async function revealCardNumber(organizationId: string, personId: string): Promise<string> {
  const revealed = await getJson(`${peoplePath(organizationId, personId)}/bank-details/reveal`, revealedSchema)
  return revealed.cardNumber
}

/** Creates or replaces a person's details (needs MANAGE_PAYROLL_DATA). Returns the refreshed row. */
export function saveBankDetails(organizationId: string, personId: string, draft: BankDraft): Promise<PayrollPerson> {
  const body: Record<string, string> = { holderName: draft.holderName.trim(), bankName: draft.bankName.trim() }
  if (draft.cardNumber.trim()) body.cardNumber = draft.cardNumber.replace(/[\s-]/g, '')
  return sendJson('put', `${peoplePath(organizationId, personId)}/bank-details`, body, 200, payrollPersonSchema)
}

export function removeBankDetails(organizationId: string, personId: string): Promise<void> {
  return deleteJson(`${peoplePath(organizationId, personId)}/bank-details`)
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
