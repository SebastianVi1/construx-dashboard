import { z } from 'zod'
import { getJson } from '../../lib/http'
import { subscriptionSchema } from '../billing/billingApi'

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
      licensesUsed: z.number(),
      trialEndsOn: z.string().nullable(),
      paidUntil: z.string().nullable(),
      pendingRequest: z
        .object({
          type: z.enum(['MONTH', 'EXTRA_LICENSES']),
          licenses: z.number(),
          amount: z.number(),
          reference: z.string(),
          requestedAt: z.string(),
        })
        .nullable(),
    }),
  ),
})

export type AdminCompany = z.infer<typeof adminCompaniesSchema>['companies'][number]

export async function listCompanies(): Promise<AdminCompany[]> {
  return (await getJson('/admin/companies', adminCompaniesSchema)).companies
}
