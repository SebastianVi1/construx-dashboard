import { z } from 'zod'
import { organizationPath } from '../../lib/apiPaths'
import { deleteJson, getJson, sendJson } from '../../lib/http'

export const paymentRequestTypeSchema = z.enum(['MONTH', 'EXTRA_LICENSES'])

/** A Payment request with where to transfer the money. */
export const paymentRequestSchema = z.object({
  id: z.string(),
  type: paymentRequestTypeSchema,
  licenses: z.number(),
  unitPrice: z.number(),
  amount: z.number(),
  reference: z.string(),
  requestedAt: z.string(),
  clabe: z.string(),
  accountHolder: z.string(),
})

export type PaymentRequest = z.infer<typeof paymentRequestSchema>

/** `GET /api/organizations/{id}/subscription`, Owner only. Dates are Mexico City calendar days. */
export const subscriptionSchema = z.object({
  status: z.enum(['TRIAL', 'ACTIVE', 'GRACE', 'READ_ONLY']),
  trialEndsOn: z.string().nullable(),
  paidUntil: z.string().nullable(),
  daysLeft: z.number().nullable(),
  /** Those in force today. */
  licenses: z.number(),
  /** Another number that a month paid ahead brings on `upcomingFrom`; both null otherwise. */
  upcomingLicenses: z.number().nullable(),
  upcomingFrom: z.string().nullable(),
  licensesUsed: z.number(),
  pricePerLicense: z.number(),
  pendingRequest: paymentRequestSchema.nullable(),
})

export type Subscription = z.infer<typeof subscriptionSchema>

export function getSubscription(organizationId: string): Promise<Subscription> {
  return getJson(`${organizationPath(organizationId)}/subscription`, subscriptionSchema)
}

const paymentRequestsPath = (organizationId: string) =>
  `${organizationPath(organizationId)}/subscription/payment-requests`

/** Ask to pay one month, or Licenses added to the paid time; the server computes the amount. */
export function createPaymentRequest(
  organizationId: string,
  type: PaymentRequest['type'],
  licenses: number,
): Promise<PaymentRequest> {
  const body = { type, licenses }
  return sendJson('post', paymentRequestsPath(organizationId), body, 201, paymentRequestSchema)
}

export function cancelPaymentRequest(organizationId: string, requestId: string): Promise<void> {
  return deleteJson(`${paymentRequestsPath(organizationId)}/${encodeURIComponent(requestId)}`)
}
