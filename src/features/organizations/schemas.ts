import { z } from 'zod'
import { TEXT_LIMITS } from '../../components/form'
import { ApiError } from '../../lib/http'

export type OrganizationValidationMessages = { nameRequired: string; nameMax: string }

/** Company name: 1 to 100 characters after trimming, within the backend's 160. */
export function makeOrganizationSchema(messages: OrganizationValidationMessages) {
  return z.object({
    name: z.string().trim().min(1, messages.nameRequired).max(TEXT_LIMITS.companyName, messages.nameMax),
  })
}

export type CreateErrorKind = 'invalidName' | 'paidRequired' | 'session' | 'generic'

/** Which message to show when `POST /api/organizations` fails. */
export function createErrorKind(error: unknown): CreateErrorKind {
  if (!(error instanceof ApiError)) return 'generic'
  if (error.status === 400) return 'invalidName'
  if (error.status === 401) return 'session'
  if (error.code === 'PAID_COMPANY_REQUIRED') return 'paidRequired'
  return 'generic'
}
