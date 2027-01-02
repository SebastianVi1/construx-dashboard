import { afterEach, describe, expect, it } from 'bun:test'
import {
  allPayments,
  changeAccount,
  listUsers,
  type AdminActivity,
  type AdminCompany,
} from '../../../features/admin/adminApi'
import { countAxis, labelledColumns, sharePercent } from '../../../features/admin/adminCharts'
import { changeText, monthLabels } from '../../../features/admin/adminFormat'
import { adminMessages } from '../../../features/admin/messages'
import {
  accountErrorKind,
  activityChanges,
  matchesFilter,
  matchesSearch,
  oneOf,
  pageIndex,
  parseSort,
  sortCompanies,
} from '../../../features/admin/adminRules'
import { toCsv } from '../../../features/admin/csv'
import { ApiError, configureHttp, type HttpRequest } from '../../../lib/http'

const company = (name: string, over: Partial<AdminCompany> = {}): AdminCompany => ({
  id: name,
  name,
  deleted: false,
  ownerName: 'José Peña',
  ownerEmail: 'jose@example.test',
  status: 'ACTIVE',
  licenses: 5,
  upcomingLicenses: null,
  upcomingFrom: null,
  licensesUsed: 1,
  trialEndsOn: null,
  paidUntil: null,
  pendingRequest: null,
  ...over,
})

describe('countAxis', () => {
  it('ends on a round number at or above the peak', () => {
    expect(countAxis(7)).toEqual({ top: 8, ticks: [0, 2, 4, 6, 8] })
    expect(countAxis(1250)).toEqual({ top: 1500, ticks: [0, 500, 1000, 1500] })
  })

  it('never splits a count into fractions, and survives an empty series', () => {
    expect(countAxis(1)).toEqual({ top: 1, ticks: [0, 1] })
    expect(countAxis(0)).toEqual({ top: 1, ticks: [0, 1] })
    for (let peak = 1; peak < 3000; peak++) {
      const { top, ticks } = countAxis(peak)
      expect(top).toBeGreaterThanOrEqual(peak)
      expect(ticks.length).toBeLessThanOrEqual(6)
      expect(ticks.every(Number.isInteger)).toBe(true)
    }
  })
})

describe('labelledColumns', () => {
  it('spaces the labels evenly and always names the last column', () => {
    expect([...labelledColumns(12)].sort((a, b) => a - b)).toEqual([1, 3, 5, 7, 9, 11])
    expect(labelledColumns(52).size).toBeLessThanOrEqual(6)
    expect(labelledColumns(52).has(51)).toBe(true)
  })
})

describe('sharePercent', () => {
  it('has no percentage of nothing', () => {
    expect(sharePercent(1, 3)).toBe(33)
    expect(sharePercent(0, 0)).toBeNull()
  })
})

describe('toCsv', () => {
  it('quotes separators, quotes and line breaks', () => {
    expect(toCsv([['a', 1, null], ['x,y', 'say "hi"', 'two\nlines']])).toBe('a,1,\r\n"x,y","say ""hi""","two\nlines"')
  })

  it('keeps customer text from running as a formula, and numbers as numbers', () => {
    expect(toCsv([['=1+1', '+52', '-x', '@a', ' =1', -5]])).toBe("'=1+1,'+52,'-x,'@a,' =1,-5")
    expect(toCsv([['=HYPERLINK("a","b")']])).toBe('"\'=HYPERLINK(""a"",""b"")"')
  })
})

describe('company filters', () => {
  const gone = company('Gone', { deleted: true })

  it('shows deleted companies only under their own filter', () => {
    expect(matchesFilter(gone, 'ALL')).toBe(false)
    expect(matchesFilter(gone, 'ACTIVE')).toBe(false)
    expect(matchesFilter(gone, 'DELETED')).toBe(true)
    expect(matchesFilter(company('Acme'), 'ALL')).toBe(true)
    expect(matchesFilter(company('Acme'), 'GRACE')).toBe(false)
  })

  it('finds by company or Owner, without accents', () => {
    expect(matchesSearch(company('Cañón Norte'), 'canon')).toBe(true)
    expect(matchesSearch(company('Acme'), 'pena acme')).toBe(true)
    expect(matchesSearch(company('Acme', { ownerName: null }), 'jose@')).toBe(true)
    expect(matchesSearch(company('Acme'), 'zeta')).toBe(false)
    expect(matchesSearch(company('Acme'), '')).toBe(true)
  })

  it('sorts both ways and leaves missing dates last', () => {
    const rows = [
      company('B'),
      company('A', { paidUntil: '2030-05-01' }),
      company('C', { paidUntil: '2030-01-01', licensesUsed: 10 }),
      company('D', { licensesUsed: 9 }),
    ]
    const names = (sort: string | null) => sortCompanies(rows, parseSort(sort)).map((row) => row.name).join('')
    expect(names(null)).toBe('ABCD')
    expect(names('-name')).toBe('DCBA')
    expect(names('paidUntil')).toBe('CABD')
    expect(names('-paidUntil')).toBe('ACBD')
    expect(names('-licensesUsed')).toBe('CDAB')
  })
})

describe('address values', () => {
  it('falls back for anything typed by hand', () => {
    expect(oneOf('26', ['12', '26'], '12')).toBe('26')
    expect(oneOf('999', ['12', '26'], '12')).toBe('12')
    expect(parseSort('-nonsense')).toEqual({ by: 'name', descending: false })
    expect([null, '1', '2', '-4', '1.5', 'x'].map(pageIndex)).toEqual([0, 0, 1, 0, 0, 0])
  })
})

describe('activityChanges', () => {
  const entry = (before: AdminActivity['before'], after: AdminActivity['after']) => activityChanges({ before, after })

  it('lists only what changed', () => {
    expect(
      entry(
        { trialEndsOn: '2030-01-01', paidUntil: null, upcoming: {} },
        { trialEndsOn: '2030-01-01', paidUntil: '2030-05-02', upcoming: { '2030-06-01': 4 } },
      ),
    ).toEqual([{ field: 'paidUntil', before: null, after: '2030-05-02' }])
  })

  it('has nothing to list for an action without states', () => {
    expect(entry(null, null)).toEqual([])
  })
})

describe('labels', () => {
  const catalog = (locale: 'en' | 'es') => ({ admin: adminMessages[locale] }) as unknown as Parameters<typeof changeText>[2]

  it('names a change in both languages', () => {
    const change = { field: 'status', before: 'PENDING', after: 'CONFIRMED' } as const
    expect(changeText(change, 'en', catalog('en'))).toBe('Status: Pending → Confirmed')
    expect(changeText(change, 'es', catalog('es'))).toBe('Estado: Pendiente → Confirmado')
  })

  it('names the month itself, not the one before, west of Greenwich', () => {
    expect(monthLabels('2030-03', 'en')).toEqual({ short: 'Mar', long: 'March 2030' })
  })
})

describe('accountErrorKind', () => {
  it('tells apart the refusals the server explains', () => {
    expect(accountErrorKind(new ApiError(409, undefined, 'ACCOUNT_IS_PLATFORM_ADMIN'))).toBe('platformAdmin')
    expect(accountErrorKind(new ApiError(409, undefined, 'EMAIL_ALREADY_VERIFIED'))).toBe('verified')
    expect(accountErrorKind(new Error('offline'))).toBe('generic')
  })
})

describe('admin panel API', () => {
  afterEach(() => configureHttp({ fetcher: async () => ({ status: 599, data: undefined }) }))

  function serve(answer: (request: HttpRequest) => { status: number; data?: unknown }): string[] {
    const seen: string[] = []
    configureHttp({
      baseUrl: '/api',
      fetcher: async (request) => {
        if (request.url.endsWith('/auth/csrf')) {
          return { status: 200, data: { headerName: 'X-XSRF-TOKEN', token: 'proof' } }
        }
        seen.push(`${request.method} ${request.url}`)
        return { data: undefined, ...answer(request) }
      },
    })
    return seen
  }

  it('sends only the filters that are set', async () => {
    const page = { items: [], total: 0, page: 0, size: 50, counts: {} }
    const seen = serve(() => ({ status: 200, data: page }))
    await listUsers('', null, 0)
    await listUsers('a&b%', 'DISABLED', 2)
    expect(seen).toEqual([
      'get /api/admin/users?page=0&size=50',
      'get /api/admin/users?query=a%26b%25&status=DISABLED&page=2&size=50',
    ])
  })

  it('exports every page of payments', async () => {
    const row = (id: string) => ({
      id,
      companyId: 'c1',
      companyName: 'Acme',
      type: 'MONTH',
      status: 'CONFIRMED',
      licenses: 5,
      amount: 250,
      reference: 'CX-7Q2K',
      requestedAt: '2030-03-10T18:00:00Z',
      requestedBy: 'ana@example.test',
      resolvedAt: null,
      resolvedBy: null,
      periodFrom: null,
      periodUntil: null,
    })
    const seen = serve(({ url }) => ({
      status: 200,
      data: url.includes('page=0')
        ? { items: [row('1'), row('2')], total: 3, page: 0, size: 100, counts: {} }
        : { items: [row('3')], total: 3, page: 1, size: 100, counts: {} },
    }))
    expect((await allPayments('CONFIRMED')).map(({ id }) => id)).toEqual(['1', '2', '3'])
    expect(seen).toHaveLength(2)
  })

  it('posts an account action', async () => {
    const seen = serve(() => ({ status: 204 }))
    await changeAccount('u1', 'sign-out')
    expect(seen).toEqual(['post /api/admin/users/u1/sign-out'])
  })
})
