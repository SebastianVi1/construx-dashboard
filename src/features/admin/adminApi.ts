import { z } from 'zod'
import { getJson, sendWithCsrf } from '../../lib/http'
import { paymentRequestTypeSchema, subscriptionSchema } from '../billing/billingApi'

/** `GET /api/admin/companies`, Platform admins only. Only the Company as a customer: nothing from inside it. */
export const adminCompaniesSchema = z.object({
  companies: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      deleted: z.boolean(),
      ownerName: z.string().nullable(),
      ownerEmail: z.string(),
      status: subscriptionSchema.shape.status,
      licenses: z.number(),
      upcomingLicenses: z.number().nullable(),
      upcomingFrom: z.string().nullable(),
      licensesUsed: z.number(),
      trialEndsOn: z.string().nullable(),
      paidUntil: z.string().nullable(),
      pendingRequest: z
        .object({
          id: z.string(),
          type: paymentRequestTypeSchema,
          licenses: z.number(),
          amount: z.number(),
          reference: z.string(),
          requestedAt: z.string(),
        })
        .nullable(),
    }),
  ),
  payingCompanies: z.number(),
  /** MXN, IVA included. */
  monthlyIncome: z.number(),
})

export type AdminOverview = z.infer<typeof adminCompaniesSchema>
export type AdminCompany = AdminOverview['companies'][number]

export function listCompanies(): Promise<AdminOverview> {
  return getJson('/admin/companies', adminCompaniesSchema)
}

async function resolve(requestId: string, outcome: 'confirm' | 'reject'): Promise<void> {
  await sendWithCsrf('post', `/admin/payment-requests/${encodeURIComponent(requestId)}/${outcome}`, undefined, 204)
}

/** The transfer arrived: the Company gets its month. */
export const confirmPayment = (requestId: string) => resolve(requestId, 'confirm')

export const rejectPayment = (requestId: string) => resolve(requestId, 'reject')

export type DateChange = { trialEndsOn?: string; paidUntil?: string }

export async function changeDates(organizationId: string, change: DateChange): Promise<void> {
  await sendWithCsrf('patch', `/admin/companies/${encodeURIComponent(organizationId)}`, change, 204)
}
