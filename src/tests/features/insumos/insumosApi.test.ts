import { describe, expect, it, mock } from 'bun:test'
import type { AxiosInstance } from 'axios'
import { configureHttp } from '../../../lib/http'
import { insumosQueryString, listInsumoTipos, pageCount, searchInsumos } from '../../../features/insumos/insumosApi'

const site = '/api/organizations/org-1/projects/p-1'

function stubApi(data: unknown) {
  const get = mock<(url: string) => Promise<{ status: number; data: unknown }>>(async () => ({ status: 200, data }))
  configureHttp({ client: { get } as unknown as AxiosInstance, baseUrl: '/api' })
  return get
}

describe('insumos API', () => {
  it('leaves blank filters out of the query string', () => {
    expect(insumosQueryString({ q: '  ', tipo: '', page: 0, size: 50 })).toBe('page=0&size=50')
    expect(insumosQueryString({ q: ' cemento gris ', tipo: 'MANO DE OBRA', page: 2, size: 50 })).toBe(
      'q=cemento+gris&tipo=MANO+DE+OBRA&page=2&size=50',
    )
  })

  it('searches the catalog of a site and parses the page', async () => {
    const get = stubApi({
      items: [{ codigo: 'EQVIB', descripcion: 'VIBRADOR', unidad: 'HOR', tipo: 'EQUIPO Y HERRAMIENTA', costo: 106.96 }],
      total: 1,
      page: 0,
      size: 50,
    })
    const page = await searchInsumos('org-1', 'p-1', { q: 'vib', tipo: '', page: 0, size: 50 })
    expect(page.items[0]?.costo).toBe(106.96)
    expect(get.mock.calls[0]?.[0]).toBe(`${site}/insumos?q=vib&page=0&size=50`)
  })

  it('lists the types with their counts', async () => {
    stubApi([{ tipo: 'MATERIAL', count: 3 }])
    expect(await listInsumoTipos('org-1', 'p-1')).toEqual([{ tipo: 'MATERIAL', count: 3 }])
  })

  it('always has at least one page', () => {
    expect(pageCount(0, 50)).toBe(1)
    expect(pageCount(50, 50)).toBe(1)
    expect(pageCount(51, 50)).toBe(2)
  })
})
