import { z } from 'zod'
import { getJson, sendWithCsrf } from '../../lib/http'
import { paymentRequestTypeSchema, subscriptionSchema } from '../billing/billingApi'

/** `GET /api/admin/companies`, Platform admins only. Each Company as a customer. */
const companySchema = z.object({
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
})

export const adminCompaniesSchema = z.object({
  companies: z.array(companySchema),
  payingCompanies: z.number(),
  /** MXN, IVA included. */
  monthlyIncome: z.number(),
})

export type AdminOverview = z.infer<typeof adminCompaniesSchema>
export type AdminCompany = AdminOverview['companies'][number]

export function listCompanies(): Promise<AdminOverview> {
  return getJson('/admin/companies', adminCompaniesSchema)
}

const roleNameSchema = z.object({ en: z.string(), es: z.string() })
const membershipStatusSchema = z.enum(['ACTIVE', 'SUSPENDED', 'LEFT'])
export const accountStates = ['ACTIVE', 'UNVERIFIED', 'DISABLED'] as const
const accountStateSchema = z.enum(accountStates)
export const paymentStatuses = ['PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED'] as const

const paymentSchema = z.object({
  id: z.string(),
  companyId: z.string(),
  companyName: z.string(),
  type: paymentRequestTypeSchema,
  status: z.enum(paymentStatuses),
  licenses: z.number(),
  amount: z.number(),
  reference: z.string(),
  requestedAt: z.string(),
  requestedBy: z.string(),
  resolvedAt: z.string().nullable(),
  resolvedBy: z.string().nullable(),
  periodFrom: z.string().nullable(),
  periodUntil: z.string().nullable(),
})

export type AdminPayment = z.infer<typeof paymentSchema>

const stateSchema = z.record(z.string(), z.unknown()).nullable()

/** One thing a Platform admin did, to a company or to an account. */
const activitySchema = z.object({
  id: z.string(),
  occurredAt: z.string(),
  actor: z.string(),
  entityType: z.string(),
  action: z.string(),
  companyId: z.string().nullable(),
  companyName: z.string().nullable(),
  userId: z.string().nullable(),
  userEmail: z.string().nullable(),
  before: stateSchema,
  after: stateSchema,
})

export type AdminActivity = z.infer<typeof activitySchema>

const userSchema = z.object({
  id: z.string(),
  email: z.string(),
  fullName: z.string().nullable(),
  state: accountStateSchema,
  platformAdmin: z.boolean(),
  /** Null for an account older than the record of creation dates. */
  createdAt: z.string().nullable(),
  lastSeenAt: z.string().nullable(),
  companies: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      deleted: z.boolean(),
      owner: z.boolean(),
      role: roleNameSchema,
      status: membershipStatusSchema,
    }),
  ),
})

export type AdminUser = z.infer<typeof userSchema>
export type AccountState = AdminUser['state']

export const adminUserDetailSchema = z.object({
  user: userSchema,
  signIn: z.object({ password: z.boolean(), google: z.boolean(), whatsApp: z.boolean() }),
  openSessions: z.number(),
  activity: z.array(activitySchema),
})

export const adminCompanyDetailSchema = z.object({
  company: companySchema,
  createdAt: z.string().nullable(),
  /** Counts only: nothing written inside the Company reaches the admin. */
  usage: z.object({
    sites: z.number(),
    tasks: z.number(),
    tasksDone: z.number(),
    progressNotes: z.number(),
    checkIns: z.number(),
    reports: z.number(),
    documents: z.number(),
    plans: z.number(),
    floorPlans: z.number(),
  }),
  members: z.array(
    z.object({
      userId: z.string(),
      email: z.string(),
      fullName: z.string().nullable(),
      role: roleNameSchema,
      owner: z.boolean(),
      status: membershipStatusSchema,
      state: accountStateSchema,
      lastSeenAt: z.string().nullable(),
    }),
  ),
  payments: z.array(paymentSchema),
  activity: z.array(activitySchema),
})

export const attentionReasons = ['PAYMENT_PENDING', 'GRACE', 'TRIAL_ENDING', 'LICENSES_FULL', 'INACTIVE'] as const

export const adminStatsSchema = z.object({
  users: z.object({
    total: z.number(),
    active: z.number(),
    unverified: z.number(),
    disabled: z.number(),
    newLast30Days: z.number(),
  }),
  activeUsers: z.object({ today: z.number(), last7Days: z.number(), last30Days: z.number() }),
  companies: z.object({
    total: z.number(),
    byStatus: z.record(subscriptionSchema.shape.status, z.number()),
    deleted: z.number(),
    paying: z.number(),
  }),
  licenses: z.object({ used: z.number(), bought: z.number() }),
  monthlyIncome: z.number(),
  pendingPayments: z.object({ count: z.number(), amount: z.number() }),
  trials: z.object({ ended: z.number(), paid: z.number() }),
  weeks: z.array(
    z.object({ start: z.string(), newUsers: z.number(), newCompanies: z.number(), activeUsers: z.number() }),
  ),
  /** `month` is YYYY-MM; MXN, IVA included. */
  income: z.array(z.object({ month: z.string(), amount: z.number() })),
  businessTypes: z.array(
    z.object({
      type: z.enum(['OWNER_DEVELOPER', 'GENERAL_CONTRACTOR', 'ARCHITECT_ENGINEER', 'SUBCONTRACTOR']),
      count: z.number(),
    }),
  ),
  undated: z.number(),
  attention: z.array(
    z.object({
      reason: z.enum(attentionReasons),
      companyId: z.string(),
      companyName: z.string(),
      date: z.string().nullable(),
    }),
  ),
})

export type AdminStats = z.infer<typeof adminStatsSchema>

/** One page of a list; `counts` says how many rows each filter value has. */
const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    total: z.number(),
    page: z.number(),
    size: z.number(),
    counts: z.record(z.string(), z.number()),
  })

export const adminUsersSchema = pageOf(userSchema)
export const adminPaymentsSchema = pageOf(paymentSchema)
export const adminActivitySchema = pageOf(activitySchema)

export const PAGE_SIZE = 50

/** `path` with the filters that are set; pages count from 0. */
function pagePath(path: string, filters: Record<string, string | null>, page: number, size = PAGE_SIZE): string {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(filters)) if (value) query.set(name, value)
  query.set('page', String(page))
  query.set('size', String(size))
  return `${path}?${query}`
}

export const getStats = (weeks: number) => getJson(`/admin/stats?weeks=${weeks}`, adminStatsSchema)

export const getCompany = (companyId: string) =>
  getJson(`/admin/companies/${encodeURIComponent(companyId)}`, adminCompanyDetailSchema)

export const listUsers = (query: string, status: AccountState | null, page: number) =>
  getJson(pagePath('/admin/users', { query, status }, page), adminUsersSchema)

export const getUser = (userId: string) => getJson(`/admin/users/${encodeURIComponent(userId)}`, adminUserDetailSchema)

export const listPayments = (status: AdminPayment['status'] | null, page: number, size?: number) =>
  getJson(pagePath('/admin/payment-requests', { status }, page, size), adminPaymentsSchema)

/** Every payment with the status, for the export. */
export async function allPayments(status: AdminPayment['status'] | null): Promise<AdminPayment[]> {
  const rows: AdminPayment[] = []
  for (let page = 0; ; page++) {
    const { items, total } = await listPayments(status, page, 100)
    rows.push(...items)
    if (items.length === 0 || rows.length >= total) return rows
  }
}

export const listActivity = (page: number) => getJson(pagePath('/admin/activity', {}, page), adminActivitySchema)

export type AccountAction = 'disable' | 'enable' | 'sign-out' | 'resend-verification'

export async function changeAccount(userId: string, action: AccountAction): Promise<void> {
  await sendWithCsrf('post', `/admin/users/${encodeURIComponent(userId)}/${action}`, undefined, 204)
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
