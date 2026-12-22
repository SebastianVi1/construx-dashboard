import { afterEach, describe, expect, it } from 'bun:test'
import {
  adminCompaniesSchema,
  changeDates,
  confirmPayment,
  listCompanies,
  rejectPayment,
} from '../../../features/admin/adminApi'
import { dateChange, resolveErrorKind, seesAdmin } from '../../../features/admin/adminRules'
import { userSchema } from '../../../features/auth/schemas'
import { ApiError, configureHttp, type HttpRequest } from '../../../lib/http'

const account = { id: 'u1', email: 'ana@example.test' }

describe('seesAdmin', () => {
  it('is true only for an account the server marks as Platform admin', () => {
    expect(seesAdmin(userSchema.parse({ ...account, platformAdmin: true }))).toBe(true)
    expect(seesAdmin(userSchema.parse({ ...account, platformAdmin: false }))).toBe(false)
    expect(seesAdmin(userSchema.parse(account))).toBe(false)
    expect(seesAdmin(null)).toBe(false)
  })
})

describe('dateChange', () => {
  const current = { trialEndsOn: '2030-03-25', paidUntil: null }

  it('sends only the dates that changed', () => {
    expect(dateChange(current, { trialEndsOn: '2030-04-01', paidUntil: '' })).toEqual({ trialEndsOn: '2030-04-01' })
    expect(dateChange(current, { trialEndsOn: '2030-03-25', paidUntil: '2030-05-02' })).toEqual({
      paidUntil: '2030-05-02',
    })
  })

  it('has nothing to send when no date changed, and an emptied field changes nothing', () => {
    expect(dateChange(current, { trialEndsOn: '2030-03-25', paidUntil: '' })).toBeNull()
    expect(dateChange(current, { trialEndsOn: '', paidUntil: '' })).toBeNull()
  })
})

describe('resolveErrorKind', () => {
  it('tells apart a request that somebody already resolved', () => {
    expect(resolveErrorKind(new ApiError(409, undefined, 'PAYMENT_REQUEST_NOT_PENDING'))).toBe('notPending')
    expect(resolveErrorKind(new ApiError(500))).toBe('generic')
  })

  it('tells apart a month with fewer Licenses than the company now uses', () => {
    expect(resolveErrorKind(new ApiError(409, undefined, 'LICENSES_BELOW_USED'))).toBe('belowUsed')
  })

  it('tells apart extra Licenses whose paid month is over', () => {
    expect(resolveErrorKind(new ApiError(409, undefined, 'PAYMENT_REQUEST_LAPSED'))).toBe('lapsed')
  })
})

describe('admin API', () => {
  afterEach(() => configureHttp({ fetcher: async () => ({ status: 599, data: undefined }) }))

  function serve(status: number, data: unknown): HttpRequest[] {
    const seen: HttpRequest[] = []
    configureHttp({
      baseUrl: '/api',
      fetcher: async (request) => {
        if (request.url.endsWith('/auth/csrf')) {
          return { status: 200, data: { headerName: 'X-XSRF-TOKEN', token: 'proof' } }
        }
        seen.push(request)
        return { status, data }
      },
    })
    return seen
  }

  it('reads the totals with the companies', async () => {
    serve(200, { companies: [], payingCompanies: 3, monthlyIncome: 1250 })
    expect(await listCompanies()).toEqual({ companies: [], payingCompanies: 3, monthlyIncome: 1250 })
  })

  it('confirms, rejects and changes dates', async () => {
    const seen = serve(204, undefined)

    await confirmPayment('r1')
    await rejectPayment('r2')
    await changeDates('c1', { paidUntil: '2030-05-02' })

    expect(seen.map(({ method, url, body }) => [method, url, body])).toEqual([
      ['post', '/api/admin/payment-requests/r1/confirm', undefined],
      ['post', '/api/admin/payment-requests/r2/reject', undefined],
      ['patch', '/api/admin/companies/c1', { paidUntil: '2030-05-02' }],
    ])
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
    upcomingLicenses: null,
    upcomingFrom: null,
    licensesUsed: 1,
    trialEndsOn: null,
    paidUntil: null,
    pendingRequest: null,
  }

  const totals = { payingCompanies: 0, monthlyIncome: 0 }

  it('reads a company with no name, dates or pending request', () => {
    expect(adminCompaniesSchema.parse({ ...totals, companies: [company] }).companies).toEqual([company as never])
  })

  it('reads a pending request', () => {
    const pendingRequest = {
      id: 'r1',
      type: 'MONTH',
      licenses: 12,
      amount: 600,
      reference: 'CX-7Q2K',
      requestedAt: '2030-03-10T18:00:00Z',
    }
    const [read] = adminCompaniesSchema.parse({ ...totals, companies: [{ ...company, pendingRequest }] }).companies
    expect(read.pendingRequest?.reference).toBe('CX-7Q2K')
  })
})
