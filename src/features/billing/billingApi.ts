import { z } from 'zod'
import { organizationPath } from '../../lib/apiPaths'
import { getJson } from '../../lib/http'

/** `GET /api/organizations/{id}/subscription`, Owner only. Dates are Mexico City calendar days. */
export const subscriptionSchema = z.object({
  status: z.enum(['TRIAL', 'ACTIVE', 'GRACE', 'READ_ONLY']),
  trialEndsOn: z.string().nullable(),
  paidUntil: z.string().nullable(),
  daysLeft: z.number().nullable(),
  licenses: z.number(),
  licensesUsed: z.number(),
  pricePerLicense: z.number(),
})

export type Subscription = z.infer<typeof subscriptionSchema>

export function getSubscription(organizationId: string): Promise<Subscription> {
  return getJson(`${organizationPath(organizationId)}/subscription`, subscriptionSchema)
}
