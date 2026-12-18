import { afterEach, describe, expect, it, mock } from 'bun:test'
import type { AxiosInstance } from 'axios'
import { ApiError, configureHttp } from '../../../lib/http'
import {
  confirmImport,
  deleteCompanyConcept,
  downloadTemplate,
  importReportSchema,
  previewImport,
} from '../../../features/conceptos/companyConceptsApi'

const csrfOk = { data: { headerName: 'X-XSRF-TOKEN', token: 'proof' } }
const BASE = '/api/organizations/org-1/company-concepts'

/** The preview example of contract §2.4. */
const report = {
  fileName: 'conceptos-obra.xlsx',
  mode: 'SKIP_EXISTING',
  applied: false,
  rowCount: 1204,
  counts: { create: 1150, update: 0, skip: 40, rejected: 14 },
  withPrice: 1102,
  rows: [
    {
      row: 2,
      codigo: 'EXT-001',
      descripcion: 'Muro de block ...',
      unidad: 'M2',
      grupo: '205',
      precioUnitario: 412.5,
      outcome: 'CREATE',
      reasons: [],
    },
    {
      row: 9,
      codigo: '10301-001',
      descripcion: '...',
      unidad: 'M2',
      grupo: '103',
      precioUnitario: null,
      outcome: 'REJECTED',
      reasons: [{ code: 'CODE_IN_CATALOG' }],
    },
    {
      row: 15,
      codigo: 'A-7',
      descripcion: '',
      unidad: 'PZA',
      grupo: null,
      precioUnitario: null,
      outcome: 'REJECTED',
      reasons: [{ code: 'DESCRIPTION_REQUIRED' }, { code: 'CODE_REPEATED', rows: [40] }],
    },
  ],
  rowsTruncated: true,
}

type Call = { method: string; url: string; body: unknown; config: Record<string, unknown> | undefined }

function stubApi(answer: { status: number; data?: unknown }) {
  const calls: Call[] = []
  const get = mock(async (url: string, config?: Record<string, unknown>) => {
    if (url.endsWith('/auth/csrf')) return csrfOk
    calls.push({ method: 'get', url, body: undefined, config })
    return answer
  })
  const send = (method: string) =>
    mock(async (url: string, ...rest: unknown[]) => {
      const body = method === 'delete' ? undefined : rest[0]
      const config = (method === 'delete' ? rest[0] : rest[1]) as Record<string, unknown> | undefined
      calls.push({ method, url, body, config })
      return answer
    })
  const client = { get, post: send('post'), put: send('put'), patch: send('patch'), delete: send('delete') }
  configureHttp({ client: client as unknown as AxiosInstance, baseUrl: '/api' })
  return calls
}

const file = new File(['Codigo,Descripcion,Unidad\nA-7,Muro,M2\n'], 'conceptos.csv', { type: 'text/csv' })

describe('company concepts API: paths and verbs (contract §2)', () => {
  afterEach(() => mock.restore())

  it('downloads the template as a blob with format and lang in the query', async () => {
    const blob = new Blob(['x'])
    const calls = stubApi({ status: 200, data: blob })
    expect(await downloadTemplate('org-1', 'csv', 'en')).toBe(blob)
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe(`${BASE}/import/template?format=csv&lang=en`)
    expect(calls[0].config?.responseType).toBe('blob')
  })

  it('previews with a multipart body that carries the file and the mode, and the CSRF header', async () => {
    const calls = stubApi({ status: 200, data: report })
    const parsed = await previewImport('org-1', file, 'UPDATE_EXISTING')
    expect(parsed.counts.create).toBe(1150)
    expect(calls).toHaveLength(1)
    expect(calls[0].method).toBe('post')
    expect(calls[0].url).toBe(`${BASE}/import/preview`)
    const body = calls[0].body as FormData
    expect(body).toBeInstanceOf(FormData)
    expect((body.get('file') as File).name).toBe('conceptos.csv')
    expect(body.get('mode')).toBe('UPDATE_EXISTING')
    expect((calls[0].config?.headers as Record<string, string>)['X-XSRF-TOKEN']).toBe('proof')
  })

  it('confirms on the import path with the same body', async () => {
    const calls = stubApi({ status: 200, data: { ...report, applied: true } })
    expect((await confirmImport('org-1', file, 'SKIP_EXISTING')).applied).toBe(true)
    expect(calls[0].url).toBe(`${BASE}/import`)
    expect((calls[0].body as FormData).get('mode')).toBe('SKIP_EXISTING')
  })

  it('reports a refused file as an ApiError with its problem code', async () => {
    stubApi({ status: 400, data: { code: 'IMPORT_MISSING_COLUMNS', columns: ['Unidad'] } })
    const error = await previewImport('org-1', file, 'SKIP_EXISTING').catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).code).toBe('IMPORT_MISSING_COLUMNS')
  })

  it('deletes with the code as a query parameter, never in the path', async () => {
    const calls = stubApi({ status: 204 })
    await deleteCompanyConcept('org-1', '11403-C-56 S/L')
    expect(calls[0].method).toBe('delete')
    expect(calls[0].url).toBe(`${BASE}?codigo=11403-C-56+S%2FL`)
  })
})

describe('ImportReport schema', () => {
  it('parses the contract example', () => {
    const parsed = importReportSchema.parse(report)
    expect(parsed.rows[2].reasons[1]).toEqual({ code: 'CODE_REPEATED', rows: [40] })
    expect(parsed.rowsTruncated).toBe(true)
  })

  it('rejects a malformed report', () => {
    expect(importReportSchema.safeParse({ ...report, counts: { create: 1 } }).success).toBe(false)
    expect(importReportSchema.safeParse({ ...report, rows: [{ ...report.rows[0], outcome: 'MAYBE' }] }).success).toBe(false)
  })
})
