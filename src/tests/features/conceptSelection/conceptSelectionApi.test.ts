import { afterEach, describe, expect, it, mock } from 'bun:test'
import type { AxiosInstance } from 'axios'
import { configureHttp } from '../../../lib/http'
import {
  confirmSelection,
  previewSelection,
  selectionPreviewSchema,
  selectionResultSchema,
} from '../../../features/conceptSelection/conceptSelectionApi'

const csrfOk = { data: { headerName: 'X-XSRF-TOKEN', token: 'proof' } }
const at = { organizationId: 'org-1', siteId: 'p-1', goalId: 'g-1' }
const S = '/api/organizations/org-1/projects/p-1/goals/g-1/concept-selection'

/** The preview example of contract §5.4. */
export const preview = {
  subpartidas: [
    {
      grupo: '103',
      name: 'Preliminares',
      total: 2219.61,
      concepts: [
        {
          codigo: '10301-001',
          source: 'CATALOG',
          descripcion: 'Trazo y nivelación ...',
          unidad: 'M2',
          quantity: 120.5,
          priceMode: 'ANALYSIS',
          unitPrice: 18.42,
          plannedCost: 2219.61,
          awaitingPrice: false,
          skippedInsumoCodes: [],
        },
      ],
    },
    {
      grupo: null,
      name: 'Extras',
      total: 0,
      concepts: [
        {
          codigo: 'EXT-001',
          source: 'COMPANY',
          descripcion: '...',
          unidad: 'LOTE',
          quantity: 1,
          priceMode: 'ANALYSIS',
          unitPrice: 0,
          plannedCost: 0,
          awaitingPrice: true,
          skippedInsumoCodes: [],
        },
      ],
    },
  ],
  conceptCount: 2,
  awaitingPriceCount: 1,
  total: 2219.61,
  partidaBudget: 10000,
  allocated: 9500,
  available: 500,
  fits: false,
  shortfall: 1719.61,
}

/** The result example of contract §5.5. */
const result = {
  subpartidas: [
    {
      id: '5b0e',
      name: 'Preliminares',
      grupo: '103',
      tasks: [
        {
          id: 'c7a1',
          name: 'Trazo y nivelación ...',
          conceptoCodigo: '10301-001',
          plannedCost: 2219.61,
          awaitingPrice: false,
          skippedInsumoCodes: [],
        },
      ],
    },
  ],
  taskCount: 1,
  awaitingPriceCount: 0,
  total: 2219.61,
}

const body = {
  items: [
    { conceptoCodigo: '10301-001', quantity: 120.5 },
    { conceptoCodigo: '11403-C-56 S/L', quantity: 1 },
  ],
  subpartidas: [
    { grupo: '103', name: 'Preliminares' },
    { grupo: null, name: 'Extras' },
  ],
}

function stubApi(answer: { status: number; data?: unknown }) {
  const calls: { method: string; url: string; body: unknown }[] = []
  const get = mock(async () => csrfOk)
  const post = mock(async (url: string, sent: unknown) => {
    calls.push({ method: 'post', url, body: sent })
    return answer
  })
  configureHttp({ client: { get, post } as unknown as AxiosInstance, baseUrl: '/api' })
  return calls
}

describe('concept selection API (contract §5)', () => {
  afterEach(() => mock.restore())

  it('previews with a POST to S/preview, codes only in the body', async () => {
    const calls = stubApi({ status: 200, data: preview })
    expect((await previewSelection(at, body)).shortfall).toBe(1719.61)
    expect(calls).toEqual([{ method: 'post', url: `${S}/preview`, body }])
  })

  it('confirms with a POST to S and expects 201', async () => {
    const calls = stubApi({ status: 201, data: result })
    expect((await confirmSelection(at, body)).taskCount).toBe(1)
    expect(calls).toEqual([{ method: 'post', url: S, body }])
  })

  it('treats a 200 on confirm as a failure', async () => {
    stubApi({ status: 200, data: result })
    expect(confirmSelection(at, body)).rejects.toThrow()
  })
})

describe('selection schemas', () => {
  it('parse the contract examples', () => {
    expect(selectionPreviewSchema.parse(preview).subpartidas[1].grupo).toBeNull()
    expect(selectionResultSchema.parse(result).subpartidas[0].tasks[0].conceptoCodigo).toBe('10301-001')
  })

  it('accept a Partida without a budget', () => {
    const none = { ...preview, partidaBudget: null, available: null, fits: false, shortfall: null }
    expect(selectionPreviewSchema.parse(none).available).toBeNull()
  })

  it('reject a malformed preview', () => {
    expect(selectionPreviewSchema.safeParse({ ...preview, fits: 'no' }).success).toBe(false)
  })
})
