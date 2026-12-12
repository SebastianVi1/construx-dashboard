import { z } from 'zod'

const moneySchema = z.string().regex(/^\d+\.\d{2}$/)

export const laborRateKinds = ['FIXED', 'NONE'] as const

export type LaborRateKind = (typeof laborRateKinds)[number]

/**
 * `LaborRate` (backend docs/labor-cost.md §1): what a person costs per day on a site, from `effectiveFrom` on.
 * `dailyAmount` is the fixed amount for FIXED and null for NONE (no rate from then on).
 */
export const laborRateSchema = z.object({
  kind: z.enum(laborRateKinds),
  dailyAmount: moneySchema.nullable(),
  effectiveFrom: z.string(),
  setBy: z.object({ membershipId: z.string().min(1), fullName: z.string().nullable() }),
})

export type LaborRate = z.infer<typeof laborRateSchema>
