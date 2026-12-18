import { describe, expect, it } from 'bun:test'
import { adminCompaniesSchema } from '../../../features/admin/adminApi'
import { seesAdmin } from '../../../features/admin/adminRules'
import { userSchema } from '../../../features/auth/schemas'

const account = { id: 'u1', email: 'ana@example.test' }

describe('seesAdmin', () => {
  it('is true only for an account the server marks as Platform admin', () => {
    expect(seesAdmin(userSchema.parse({ ...account, platformAdmin: true }))).toBe(true)
    expect(seesAdmin(userSchema.parse({ ...account, platformAdmin: false }))).toBe(false)
    expect(seesAdmin(userSchema.parse(account))).toBe(false)
    expect(seesAdmin(null)).toBe(false)
  })
})

describe('adminCompaniesSchema', () => {
  const company = {
    id: 'c1',
    name: 'Acme',
    deleted: false,
    ownerName: null,
    ownerEmail: 'ana@example.test',
    status: 'READ_ONLY',
    licenses: 0,
    licensesUsed: 1,
    trialEndsOn: null,
    paidUntil: null,
    pendingRequest: null,
  }

  it('reads a company with no name, dates or pending request', () => {
    expect(adminCompaniesSchema.parse({ companies: [company] }).companies).toEqual([company as never])
  })

  it('reads a pending request', () => {
    const pendingRequest = {
      type: 'MONTH',
      licenses: 12,
      amount: 600,
      reference: 'CX-7Q2K',
      requestedAt: '2030-03-10T18:00:00Z',
    }
    const [read] = adminCompaniesSchema.parse({ companies: [{ ...company, pendingRequest }] }).companies
    expect(read.pendingRequest?.reference).toBe('CX-7Q2K')
  })
})
