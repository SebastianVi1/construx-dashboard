import { afterEach, describe, expect, it, mock } from 'bun:test'
import type { AxiosInstance } from 'axios'
import { ApiError, configureHttp } from '../../../lib/http'
import {
  listPayrollPeople,
  payrollErrorKind,
  payrollListSchema,
  removeBankDetails,
  revealCardNumber,
  saveBankDetails,
} from '../../../features/payroll/payrollApi'
import { managesPayroll, seesPayroll } from '../../../features/payroll/payrollAccess'
import { seededRoles } from '../../support/seededRoles'

const row = {
  membershipId: 'm-1',
  fullName: 'Ana Perez',
  avatarUrl: null,
  bank: { holderName: 'Ana Perez', bankName: 'BBVA', cardLast4: '1111', updatedAt: '2026-12-11T18:00:00Z' },
}

const csrfOk = { data: { headerName: 'X-XSRF-TOKEN', token: 'proof' } }

function stubApi(responses: { get?: (url: string) => unknown; send?: () => unknown } = {}) {
  const get = mock(async (url: string) => (url.endsWith('/auth/csrf') ? csrfOk : responses.get?.(url)))
  const send = mock(async () => responses.send?.())
  configureHttp({ client: { get, post: send, put: send, patch: send, delete: send } as unknown as AxiosInstance, baseUrl: '/api' })
  return { get, send }
}

describe('payrollListSchema', () => {
  it('parses a list and defaults a missing bank to null', () => {
    const parsed = payrollListSchema.parse({
      total: 2,
      withDetails: 1,
      missing: 1,
      people: [row, { membershipId: 'm-2', fullName: null }],
    })
    expect(parsed.people[1].bank).toBeNull()
    expect(parsed.people[1].avatarUrl).toBeNull()
  })

  it('never keeps a full card number: the schema has no such field', () => {
    const parsed = payrollListSchema.parse({
      total: 1,
      withDetails: 1,
      missing: 0,
      people: [{ ...row, bank: { ...row.bank, cardNumber: '4111111111111111' } }],
    })
    expect(JSON.stringify(parsed)).not.toContain('4111111111111111')
  })
})

describe('payroll requests', () => {
  afterEach(() => mock.restore())

  it('loads the list from the organization payroll path', async () => {
    const { get } = stubApi({ get: () => ({ status: 200, data: { total: 1, withDetails: 1, missing: 0, people: [row] } }) })
    const list = await listPayrollPeople('org 1')
    expect(list.people[0].bank?.cardLast4).toBe('1111')
    expect(get.mock.calls[0][0]).toBe('/api/organizations/org%201/payroll/people')
  })

  it('reveals the card of one person', async () => {
    const { get } = stubApi({ get: () => ({ status: 200, data: { cardNumber: '4111111111111111' } }) })
    expect(await revealCardNumber('org-1', 'm 1')).toBe('4111111111111111')
    expect(get.mock.calls[0][0]).toBe('/api/organizations/org-1/payroll/people/m%201/bank-details/reveal')
  })

  it('saves with the digits only, and omits an empty card so the server keeps it', async () => {
    const { send } = stubApi({ send: () => ({ status: 200, data: row }) })
    await saveBankDetails('org-1', 'm-1', { holderName: ' Ana Perez ', bankName: 'BBVA', cardNumber: '4111 1111-1111 1111' })
    await saveBankDetails('org-1', 'm-1', { holderName: 'Ana Perez', bankName: 'BBVA', cardNumber: '  ' })
    const [url, first] = send.mock.calls[0] as unknown as [string, unknown]
    const [, second] = send.mock.calls[1] as unknown as [string, unknown]
    expect(url).toBe('/api/organizations/org-1/payroll/people/m-1/bank-details')
    expect(first).toEqual({ holderName: 'Ana Perez', bankName: 'BBVA', cardNumber: '4111111111111111' })
    expect(second).toEqual({ holderName: 'Ana Perez', bankName: 'BBVA' })
  })

  it('removes one person details', async () => {
    const { send } = stubApi({ send: () => ({ status: 204, data: null }) })
    await removeBankDetails('org-1', 'm-1')
    const [url] = send.mock.calls[0] as unknown as [string]
    expect(url).toBe('/api/organizations/org-1/payroll/people/m-1/bank-details')
  })
})

describe('payrollErrorKind', () => {
  it('maps statuses to the messages the screen shows', () => {
    expect(payrollErrorKind(new Error('x'))).toBe('generic')
    expect(payrollErrorKind(new ApiError(400))).toBe('invalid')
    expect(payrollErrorKind(new ApiError(401))).toBe('session')
    expect(payrollErrorKind(new ApiError(403))).toBe('forbidden')
    expect(payrollErrorKind(new ApiError(404))).toBe('notFound')
    expect(payrollErrorKind(new ApiError(500))).toBe('generic')
  })
})

describe('payroll access', () => {
  it('opens for Owner, Administrator and Finance, and nobody else', () => {
    for (const role of ['OWNER', 'ADMINISTRATOR', 'FINANCE'] as const) {
      expect(seesPayroll(seededRoles[role])).toBe(true)
      expect(managesPayroll(seededRoles[role])).toBe(true)
    }
    for (const role of ['MEMBER', 'WORKER', 'RESIDENT', 'SITE_MANAGER', 'SUPERINTENDENT'] as const) {
      expect(seesPayroll(seededRoles[role])).toBe(false)
      expect(managesPayroll(seededRoles[role])).toBe(false)
    }
    expect(seesPayroll(null)).toBe(false)
  })
})
