import { afterEach, describe, expect, it, mock } from 'bun:test'
import type { AxiosInstance } from 'axios'
import { configureHttp } from '../../../lib/http'
import {
  conceptDetailSchema,
  conceptoSchema,
  conceptosQueryString,
  searchConceptos,
} from '../../../features/conceptos/conceptosApi'

const item = {
  codigo: 'EXT-001',
  descripcion: 'Muro de block',
  unidad: 'M2',
  grupo: '205',
  lineCount: 0,
  priceMode: 'MANUAL',
  price: 412.5,
  priceSource: 'MANUAL',
}

const detail = {
  codigo: 'EXT-001',
  descripcion: 'Muro de block',
  unidad: 'M2',
  grupo: '205',
  lines: [],
  directCost: 0,
  missingCount: 0,
  priceMode: 'MANUAL',
  manualPrice: 412.5,
  price: 412.5,
  priceSource: 'MANUAL',
}

describe('concept search query (company-concepts.md §4.1)', () => {
  const base = { q: '', grupo: '', page: 0, size: 20 }

  it('leaves source out for ALL or when not given', () => {
    expect(conceptosQueryString(base)).toBe('page=0&size=20')
    expect(conceptosQueryString({ ...base, source: 'ALL' })).toBe('page=0&size=20')
  })

  it('sends CATALOG and COMPANY', () => {
    expect(conceptosQueryString({ ...base, source: 'COMPANY' })).toBe('page=0&size=20&source=COMPANY')
    expect(conceptosQueryString({ ...base, q: 'muro', grupo: '205', source: 'CATALOG' })).toBe(
      'q=muro&grupo=205&page=0&size=20&source=CATALOG',
    )
  })

  it('searches with the source in the query string', async () => {
    const urls: string[] = []
    const get = mock(async (url: string) => {
      urls.push(url)
      return { status: 200, data: { items: [{ ...item, source: 'COMPANY' }], total: 1, page: 0, size: 20 } }
    })
    configureHttp({ client: { get } as unknown as AxiosInstance, baseUrl: '/api' })
    const page = await searchConceptos('org-1', { ...base, source: 'COMPANY' })
    expect(urls).toEqual(['/api/organizations/org-1/conceptos?page=0&size=20&source=COMPANY'])
    expect(page.items[0].source).toBe('COMPANY')
  })

  afterEach(() => mock.restore())
})

describe('concept schemas carry the source', () => {
  it('accepts COMPANY and CATALOG on items and details', () => {
    expect(conceptoSchema.parse({ ...item, source: 'COMPANY' }).source).toBe('COMPANY')
    expect(conceptDetailSchema.parse({ ...detail, source: 'CATALOG' }).source).toBe('CATALOG')
  })

  it('reads a missing source as CATALOG, the only list before company concepts', () => {
    expect(conceptoSchema.parse(item).source).toBe('CATALOG')
    expect(conceptDetailSchema.parse(detail).source).toBe('CATALOG')
  })

  it('rejects an unknown source', () => {
    expect(conceptoSchema.safeParse({ ...item, source: 'OTHER' }).success).toBe(false)
  })
})
