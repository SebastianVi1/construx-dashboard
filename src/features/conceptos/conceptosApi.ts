import { z } from 'zod'
import { organizationPath } from '../../lib/apiPaths'
import { ApiError, getJson, sendJson, sendWithCsrf } from '../../lib/http'

/**
 * Catalog concepts and the company's unit price analysis (`construx/docs/conceptos.md`). The paths are under the
 * organization, not the Site: the analysis belongs to the company. A concept code may hold spaces, `/` or `Ó`, so it
 * never goes in a path: reads send it in the query string, writes in the body. Lines are addressed by their id.
 */

/** Where a concept's price comes from: the company's analysis (the default) or a price typed by hand. */
export const priceModeSchema = z.enum(['ANALYSIS', 'MANUAL'])

export type PriceMode = z.infer<typeof priceModeSchema>

/** Source of the effective price: `NONE` is analysis mode without lines, so there is no price. */
export const priceSourceSchema = z.enum(['MANUAL', 'ANALYSIS', 'NONE'])

export type PriceSource = z.infer<typeof priceSourceSchema>

/** Which list a concept belongs to: the read-only reference catalog or the company's own (ADR 0022). */
export const conceptSourceSchema = z.enum(['CATALOG', 'COMPANY'])

export type ConceptSource = z.infer<typeof conceptSourceSchema>

/** The search's list filter; `ALL` (the default) is never sent. */
export type ConceptSearchSource = 'ALL' | ConceptSource

/** `source` arrived with company concepts; an answer without it can only be a Catalog concept. */
const sourceField = conceptSourceSchema.default('CATALOG')

/**
 * One concept of the global catalog or of the company's own list, with the number of analysis lines this company has for it and its effective
 * price (MXN per unit of the concept; null when the source is `NONE`).
 */
export const conceptoSchema = z.object({
  codigo: z.string(),
  descripcion: z.string(),
  unidad: z.string(),
  grupo: z.string().nullable(),
  lineCount: z.number().int(),
  priceMode: priceModeSchema,
  price: z.number().nullable(),
  priceSource: priceSourceSchema,
  source: sourceField,
})

export type Concepto = z.infer<typeof conceptoSchema>

export const conceptoPageSchema = z.object({
  items: z.array(conceptoSchema),
  total: z.number().int(),
  page: z.number().int(),
  size: z.number().int(),
})

export type ConceptoPage = z.infer<typeof conceptoPageSchema>

const grupoCountSchema = z.object({ grupo: z.string(), count: z.number().int() })

export type GrupoCount = z.infer<typeof grupoCountSchema>

/** The insumo of a line. When the code left the catalog only `codigo` is set. Money is MXN. */
const lineInsumoSchema = z.object({
  codigo: z.string(),
  descripcion: z.string().nullable(),
  unidad: z.string().nullable(),
  tipo: z.string().nullable(),
  costo: z.number().nullable(),
})

export const analysisLineSchema = z.object({
  id: z.string(),
  insumo: lineInsumoSchema,
  quantity: z.number(),
  amount: z.number(),
  missing: z.boolean(),
})

export type AnalysisLine = z.infer<typeof analysisLineSchema>

export const conceptDetailSchema = z.object({
  codigo: z.string(),
  descripcion: z.string(),
  unidad: z.string(),
  grupo: z.string().nullable(),
  lines: z.array(analysisLineSchema),
  directCost: z.number(),
  missingCount: z.number().int(),
  priceMode: priceModeSchema,
  /** The stored typed price, kept in both modes; null when none was ever saved. */
  manualPrice: z.number().nullable(),
  price: z.number().nullable(),
  priceSource: priceSourceSchema,
  source: sourceField,
})

export type ConceptDetail = z.infer<typeof conceptDetailSchema>

export type ConceptoQuery = { q: string; grupo: string; page: number; size: number; source?: ConceptSearchSource }

export type NewAnalysisLine = { conceptoCodigo: string; insumoCodigo: string; quantity: number }

/** The body of `PUT /conceptos/price`; `manualPrice` (MXN) is sent only when given, otherwise the stored one stays. */
export type ConceptPriceChange = { conceptoCodigo: string; mode: PriceMode; manualPrice?: number }

function conceptosPath(organizationId: string): string {
  return `${organizationPath(organizationId)}/conceptos`
}

/** Query string of a search; blank filters and the `ALL` source are left out. */
export function conceptosQueryString({ q, grupo, page, size, source }: ConceptoQuery): string {
  const params = new URLSearchParams()
  if (q.trim()) params.set('q', q.trim())
  if (grupo.trim()) params.set('grupo', grupo.trim())
  params.set('page', String(page))
  params.set('size', String(size))
  if (source && source !== 'ALL') params.set('source', source)
  return params.toString()
}

/** Path of one concept's detail; the code travels encoded in the query string. */
export function conceptDetailPath(organizationId: string, codigo: string): string {
  return `${conceptosPath(organizationId)}/detail?${new URLSearchParams({ codigo })}`
}

function linePath(organizationId: string, lineId: string): string {
  return `${conceptosPath(organizationId)}/lines/${encodeURIComponent(lineId)}`
}

export function searchConceptos(organizationId: string, query: ConceptoQuery): Promise<ConceptoPage> {
  return getJson(`${conceptosPath(organizationId)}?${conceptosQueryString(query)}`, conceptoPageSchema)
}

export function listConceptoGrupos(organizationId: string): Promise<GrupoCount[]> {
  return getJson(`${conceptosPath(organizationId)}/grupos`, z.array(grupoCountSchema))
}

export function getConceptDetail(organizationId: string, codigo: string): Promise<ConceptDetail> {
  return getJson(conceptDetailPath(organizationId, codigo), conceptDetailSchema)
}

/** Add an insumo to a concept's analysis; answers the concept's detail after the insert. */
export function addConceptLine(organizationId: string, line: NewAnalysisLine): Promise<ConceptDetail> {
  return sendJson('post', `${conceptosPath(organizationId)}/lines`, line, 201, conceptDetailSchema)
}

export function changeLineQuantity(organizationId: string, lineId: string, quantity: number): Promise<ConceptDetail> {
  return sendJson('patch', linePath(organizationId, lineId), { quantity }, 200, conceptDetailSchema)
}

/** Remove a line; unlike most deletes this answers 200 with the concept's detail. */
export async function removeConceptLine(organizationId: string, lineId: string): Promise<ConceptDetail> {
  const data = await sendWithCsrf('delete', linePath(organizationId, lineId), undefined, 200)
  const parsed = conceptDetailSchema.safeParse(data)
  if (!parsed.success) throw new ApiError(200)
  return parsed.data
}

/** Set a concept's Price mode, and optionally its Manual price; answers the concept's detail. */
export function setConceptPrice(organizationId: string, change: ConceptPriceChange): Promise<ConceptDetail> {
  const body: ConceptPriceChange = { conceptoCodigo: change.conceptoCodigo, mode: change.mode }
  if (change.manualPrice !== undefined) body.manualPrice = change.manualPrice
  return sendJson('put', `${conceptosPath(organizationId)}/price`, body, 200, conceptDetailSchema)
}
