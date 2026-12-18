import { describe, expect, it } from 'bun:test'
import { billingView, formatDay, seesBilling } from '../../../features/billing/billingRules'
import { subscriptionSchema, type Subscription } from '../../../features/billing/billingApi'

const trial: Subscription = {
  status: 'TRIAL',
  trialEndsOn: '2030-03-25',
  paidUntil: null,
  daysLeft: 15,
  licenses: 10,
  licensesUsed: 1,
  pricePerLicense: 50,
}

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
