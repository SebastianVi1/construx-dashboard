import { z } from 'zod'
import { sitePath } from '../../lib/apiPaths'
import { getJson } from '../../lib/http'

/** One row of the global insumos catalog (`InsumoRepository.Insumo`); the cost is in MXN. */
export const insumoSchema = z.object({
  codigo: z.string(),
  descripcion: z.string(),
  unidad: z.string(),
  tipo: z.string(),
  costo: z.number(),
})

export type Insumo = z.infer<typeof insumoSchema>

export const insumoPageSchema = z.object({
  items: z.array(insumoSchema),
  total: z.number().int(),
  page: z.number().int(),
  size: z.number().int(),
})

export type InsumoPage = z.infer<typeof insumoPageSchema>

const tipoCountSchema = z.object({ tipo: z.string(), count: z.number().int() })

export type TipoCount = z.infer<typeof tipoCountSchema>

export type InsumoQuery = { q: string; tipo: string; page: number; size: number }

/** Query string of a search; blank filters are left out. */
export function insumosQueryString({ q, tipo, page, size }: InsumoQuery): string {
  const params = new URLSearchParams()
  if (q.trim()) params.set('q', q.trim())
  if (tipo) params.set('tipo', tipo)
  params.set('page', String(page))
  params.set('size', String(size))
  return params.toString()
}

export function searchInsumos(organizationId: string, siteId: string, query: InsumoQuery): Promise<InsumoPage> {
  return getJson(`${sitePath(organizationId, siteId)}/insumos?${insumosQueryString(query)}`, insumoPageSchema)
}

export function listInsumoTipos(organizationId: string, siteId: string): Promise<TipoCount[]> {
  return getJson(`${sitePath(organizationId, siteId)}/insumos/tipos`, z.array(tipoCountSchema))
}

/** Pages of `size` needed for `total` rows; at least one so an empty result still has a page 1. */
export function pageCount(total: number, size: number): number {
  return Math.max(1, Math.ceil(total / size))
}
