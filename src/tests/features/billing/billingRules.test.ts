import { describe, expect, it } from 'bun:test'
import {
  billingView,
  endingSoonBanner,
  extraPaymentLapsed,
  formatDay,
  offersExtraLicenses,
  makeExtraLicensesSchema,
  makePaymentRequestSchema,
  paymentErrorKind,
  readOnlyBanner,
  seesBilling,
  suggestedLicenses,
  upcomingChange,
} from '../../../features/billing/billingRules'
import { myAccessSchema } from '../../../features/permissions/can'
import { ApiError } from '../../../lib/http'
import { subscriptionSchema, type Subscription } from '../../../features/billing/billingApi'

const trial: Subscription = {
  status: 'TRIAL',
  trialEndsOn: '2030-03-25',
  paidUntil: null,
  daysLeft: 15,
  licenses: 10,
  upcomingLicenses: null,
  upcomingFrom: null,
  licensesUsed: 1,
  pricePerLicense: 50,
  pendingRequest: null,
}

const pending = {
  id: 'r1',
  type: 'MONTH' as const,
  licenses: 12,
  unitPrice: 50,
  amount: 600,
  reference: '4821973',
  requestedAt: '2030-03-10T18:00:00Z',
  clabe: '012180001234567897',
  accountHolder: 'Construx Test SA',
}

const validation = { whole: 'whole', belowUsed: 'below {used}', max: 'max' }

describe('billingView', () => {
  it('shows the trial end and the days left during a trial', () => {
    expect(billingView(trial)).toEqual({ date: { kind: 'trialEnds', on: '2030-03-25' }, daysLeft: 15 })
  })

  it('shows the paid-until date once a month is paid, including in grace', () => {
    const active: Subscription = { ...trial, status: 'ACTIVE', paidUntil: '2030-04-25', daysLeft: 20 }
    expect(billingView(active)).toEqual({ date: { kind: 'paidUntil', on: '2030-04-25' }, daysLeft: 20 })
    expect(billingView({ ...active, status: 'GRACE', daysLeft: null })).toEqual({
      date: { kind: 'paidUntil', on: '2030-04-25' },
      daysLeft: null,
    })
  })

  it('shows when a read-only company lapsed, or no date when it never had one', () => {
    const lapsed: Subscription = { ...trial, status: 'READ_ONLY', daysLeft: null }
    expect(billingView(lapsed).date).toEqual({ kind: 'trialEnded', on: '2030-03-25' })
    expect(billingView({ ...lapsed, paidUntil: '2030-04-25' }).date).toEqual({ kind: 'paidEnded', on: '2030-04-25' })
    expect(billingView({ ...lapsed, trialEndsOn: null }).date).toBeNull()
  })
})

describe('subscriptionSchema', () => {
  it('reads the backend response and refuses an unknown status', () => {
    expect(subscriptionSchema.parse(trial)).toEqual(trial)
    expect(subscriptionSchema.safeParse({ ...trial, status: 'PAUSED' }).success).toBe(false)
  })
})

describe('formatDay', () => {
  it('keeps the calendar day whatever the time zone of the browser', () => {
    expect(formatDay('2030-03-25', 'en')).toBe('Mar 25, 2030')
  })
})

describe('seesBilling', () => {
  it('is for the Owner only', () => {
    expect(seesBilling({ code: 'OWNER', name: 'Owner' })).toBe(true)
    expect(seesBilling({ code: 'ADMINISTRATOR', name: 'Administrator' })).toBe(false)
    expect(seesBilling(null)).toBe(false)
  })
})

describe('read-only banner', () => {
  const member = { membershipId: 'm-1', role: { code: 'WORKER', name: 'Worker' }, permissions: [] }
  const owner = { ...member, role: { code: 'OWNER', name: 'Owner' } }

  it('reads the status the current-member response carries', () => {
    expect(myAccessSchema.parse({ ...member, subscriptionStatus: 'READ_ONLY' }).subscriptionStatus).toBe('READ_ONLY')
  })

  it('is shown to every member of a read-only company, telling the Owner apart', () => {
    expect(readOnlyBanner({ ...member, subscriptionStatus: 'READ_ONLY' })).toBe('member')
    expect(readOnlyBanner({ ...owner, subscriptionStatus: 'READ_ONLY' })).toBe('owner')
  })

  it('is not shown while the company can make changes, or before access is known', () => {
    for (const subscriptionStatus of ['TRIAL', 'ACTIVE', 'GRACE'] as const) {
      expect(readOnlyBanner({ ...owner, subscriptionStatus })).toBeNull()
    }
    expect(readOnlyBanner(null)).toBeNull()
  })
})

describe('payment request', () => {
  const schema = makePaymentRequestSchema(3, validation)
  const error = (licenses: string) => schema.safeParse({ licenses }).error?.issues[0]?.message

  it('takes a whole number of Licenses that covers those in use', () => {
    expect(schema.parse({ licenses: '3' })).toEqual({ licenses: '3' })
    expect(error('10000')).toBeUndefined()
  })

  it('refuses a missing, fractional or out of range number', () => {
    expect(error('')).toBe('whole')
    expect(error('2.5')).toBe('whole')
    expect(error('0')).toBe('whole')
    expect(error('10001')).toBe('max')
  })

  it('says how many are in use when the number is below it', () => {
    expect(error('2')).toBe('below 3')
  })

  it('suggests what was bought, and never less than is in use', () => {
    expect(suggestedLicenses(trial)).toBe(10)
    expect(suggestedLicenses({ ...trial, licensesUsed: 14 })).toBe(14)
    expect(suggestedLicenses({ ...trial, licenses: 0, licensesUsed: 0 })).toBe(1)
  })

  it('suggests the number already paid for the coming month', () => {
    const renewed = { ...trial, licenses: 5, upcomingLicenses: 3, upcomingFrom: '2030-04-25' }
    expect(suggestedLicenses(renewed)).toBe(3)
  })

  it('reads the pending request with its transfer instructions', () => {
    expect(subscriptionSchema.parse({ ...trial, pendingRequest: pending }).pendingRequest).toEqual(pending)
  })

  it('maps each refusal to its own message', () => {
    const conflict = (code: string) => paymentErrorKind(new ApiError(409, undefined, code))
    expect(conflict('LICENSES_BELOW_USED')).toBe('belowUsed')
    expect(conflict('PAYMENT_REQUEST_PENDING')).toBe('pending')
    expect(conflict('PAYMENT_REQUEST_NOT_PENDING')).toBe('notPending')
    expect(conflict('PAYMENT_DETAILS_NOT_CONFIGURED')).toBe('notConfigured')
    expect(conflict('OTHER')).toBe('generic')
    expect(paymentErrorKind(new Error('offline'))).toBe('generic')
  })
})

describe('upcomingChange', () => {
  it('is there only when a month paid ahead has another number', () => {
    expect(upcomingChange(trial)).toBeNull()
    expect(upcomingChange({ ...trial, upcomingLicenses: 12, upcomingFrom: '2030-03-25' })).toEqual({
      licenses: 12,
      from: '2030-03-25',
      capped: false,
    })
  })

  it('says when the lower coming number already limits who can join', () => {
    const lower = { ...trial, upcomingLicenses: 4, upcomingFrom: '2030-03-25' }
    expect(upcomingChange(lower)?.capped).toBe(true)
  })
})

describe('extra Licenses', () => {
  const active: Subscription = { ...trial, status: 'ACTIVE', paidUntil: '2030-04-25', daysLeft: 15 }

  it('are offered only during a paid month', () => {
    expect(offersExtraLicenses(active)).toBe(true)
    for (const status of ['TRIAL', 'GRACE', 'READ_ONLY'] as const) {
      expect(offersExtraLicenses({ ...active, status })).toBe(false)
    }
  })

  it('takes a whole number to add, whatever is in use', () => {
    const schema = makeExtraLicensesSchema(validation)
    const error = (licenses: string) => schema.safeParse({ added: licenses }).error?.issues[0]?.message
    expect(error('1')).toBeUndefined()
    expect(error('0')).toBe('whole')
    expect(error('1.5')).toBe('whole')
    expect(error('10001')).toBe('max')
  })

  it('marks a pending request as lapsed once the paid month is over', () => {
    const extra = { ...pending, type: 'EXTRA_LICENSES' as const }
    expect(extraPaymentLapsed({ ...active, pendingRequest: extra })).toBe(false)
    expect(extraPaymentLapsed({ ...active, status: 'GRACE', pendingRequest: extra })).toBe(true)
    expect(extraPaymentLapsed({ ...active, status: 'GRACE', pendingRequest: pending })).toBe(false)
    expect(extraPaymentLapsed({ ...active, status: 'GRACE' })).toBe(false)
  })

  it('says when they can no longer be added', () => {
    expect(paymentErrorKind(new ApiError(409, undefined, 'EXTRA_LICENSES_NOT_AVAILABLE'))).toBe('extraNotAvailable')
  })
})

describe('endingSoonBanner', () => {
  const owner = { membershipId: 'm1', role: { code: 'OWNER', name: 'Owner' }, permissions: [] }
  const warned = (subscriptionStatus: 'TRIAL' | 'ACTIVE', subscriptionEndsInDays: number | null) =>
    endingSoonBanner({ ...owner, subscriptionStatus, subscriptionEndsInDays })

  it('warns the Owner from 3 days before the Trial or paid month ends', () => {
    expect(warned('TRIAL', 4)).toBeNull()
    expect(warned('TRIAL', 3)).toEqual({ kind: 'trial', days: 3 })
    expect(warned('ACTIVE', 1)).toEqual({ kind: 'month', days: 1 })
  })

  it('stays quiet when nothing is about to end, as with a next month already paid', () => {
    expect(warned('TRIAL', null)).toBeNull()
    expect(endingSoonBanner(null)).toBeNull()
  })

  it('reads the days the server sends', () => {
    expect(myAccessSchema.parse({ ...owner, subscriptionEndsInDays: 2 }).subscriptionEndsInDays).toBe(2)
    expect(myAccessSchema.parse({ ...owner, subscriptionEndsInDays: null }).subscriptionEndsInDays).toBeNull()
  })
})
