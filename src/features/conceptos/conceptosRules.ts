import { formatMessage, type Messages } from '../../i18n'
import { ApiError } from '../../lib/http'
import { canPerform, type MyAccess, type PermissionAction } from '../permissions/can'
import type { ConceptPriceChange, PriceMode, PriceSource } from './conceptosApi'

/** The analysis allows at most this many lines per concept (contract §3.4); the server sends the real `limit`. */
export const ANALYSIS_LINE_LIMIT = 200

/** Quantity input rules: the server takes up to 12 integer digits and 6 decimals. */
export const QUANTITY_RULES = { decimals: 6, maxDigits: 12 }

/** Manual price input rules: 12 integer digits and cents (contract §3.8). */
export const PRICE_RULES = { decimals: 2, maxDigits: 12 }

/** What the user did in the price block. */
export type PriceAction = { type: 'chooseManual' } | { type: 'chooseAnalysis' } | { type: 'save'; manualPrice: number }

/**
 * The request a price-block action sends (contract §5), without `conceptoCodigo`; `'reveal'` when it only opens the
 * price field (manual chosen with no stored price, which the server would answer with MANUAL_PRICE_REQUIRED), or
 * null when nothing changes (choosing the mode already in use).
 */
export function priceRequest(
  current: { priceMode: PriceMode; manualPrice: number | null },
  action: PriceAction,
): Omit<ConceptPriceChange, 'conceptoCodigo'> | 'reveal' | null {
  switch (action.type) {
    case 'save':
      return { mode: 'MANUAL', manualPrice: action.manualPrice }
    case 'chooseAnalysis':
      return current.priceMode === 'ANALYSIS' ? null : { mode: 'ANALYSIS' }
    case 'chooseManual':
      if (current.priceMode === 'MANUAL') return null
      return current.manualPrice === null ? 'reveal' : { mode: 'MANUAL' }
  }
}

/** The effective price as text with its source tag, or "No price" without a tag. */
export function priceLabel(
  { price, priceSource }: { price: number | null; priceSource: PriceSource },
  messages: Messages,
  money: (amountMxn: number) => string,
): { amount: string; source: string | null } {
  const t = messages.conceptos.price
  if (priceSource === 'NONE' || price === null) return { amount: t.none, source: null }
  return { amount: money(price), source: t.source[priceSource] }
}

/** A typed Manual price as a number, or null unless it is a number of 0 or more. */
export function manualPriceValue(raw: string): number | null {
  if (!/^\d+(\.\d+)?$/.test(raw)) return null
  return Number(raw)
}

/** Who sees the Concepts tab and who may change an analysis. Editing needs the view permission too. */
export function conceptosAccess(can: (action: PermissionAction) => boolean): { view: boolean; edit: boolean } {
  const view = can('VIEW_PRICES')
  return { view, edit: view && can('MANAGE_PRICES') }
}

/**
 * Who may search the concept list and its Groups (company-concepts.md §4.1): VIEW_PRICES company-wide, or
 * BUILD_FROM_CONCEPTS at any scope, since the company's list is not Site data.
 */
export function conceptSearchAllowed(access: MyAccess | null): boolean {
  if (canPerform(access, 'VIEW_PRICES')) return true
  return access?.permissions.some((permission) => permission.action === 'BUILD_FROM_CONCEPTS') ?? false
}

/** A Group is shown by its code, "Group 103" / "Grupo 103". */
export function grupoLabel(grupo: string, messages: Messages): string {
  return formatMessage(messages.conceptos.groupLabel, { grupo })
}

/** The typed quantity as a number, or null unless it is greater than 0. */
export function quantityValue(raw: string): number | null {
  if (!/^\d+(\.\d+)?$/.test(raw)) return null
  const value = Number(raw)
  return value > 0 ? value : null
}

export type ConceptoErrorKind =
  | 'unknownConcepto'
  | 'unknownInsumo'
  | 'duplicateLine'
  | 'lineLimit'
  | 'manualPriceRequired'
  | 'unavailable'
  | 'forbidden'
  | 'notFound'
  | 'invalid'
  | 'conflict'
  | 'failed'

/** What went wrong with a concepts request, from the problem `code` first and the status second. */
export function conceptoErrorKind(error: unknown): ConceptoErrorKind {
  if (!(error instanceof ApiError)) return 'failed'
  switch (error.code) {
    case 'UNKNOWN_CONCEPTO':
      return 'unknownConcepto'
    case 'UNKNOWN_INSUMO':
      return 'unknownInsumo'
    case 'DUPLICATE_LINE':
      return 'duplicateLine'
    case 'ANALYSIS_LINE_LIMIT':
      return 'lineLimit'
    case 'MANUAL_PRICE_REQUIRED':
      return 'manualPriceRequired'
  }
  if (error.status === 503) return 'unavailable'
  if (error.status === 403) return 'forbidden'
  if (error.status === 404) return 'notFound'
  if (error.status === 400) return 'invalid'
  if (error.status === 409) return 'conflict'
  return 'failed'
}

/** The bilingual message for a failed concepts request; 503 reuses the insumos "catalog unavailable" text. */
export function conceptoErrorText(error: unknown, messages: Messages): string {
  const kind = conceptoErrorKind(error)
  if (kind === 'unavailable') return messages.insumos.unavailable
  if (kind === 'lineLimit') {
    const limit = (error instanceof ApiError ? error.problemNumber('limit') : undefined) ?? ANALYSIS_LINE_LIMIT
    return formatMessage(messages.conceptos.errors.lineLimit, { limit })
  }
  return messages.conceptos.errors[kind]
}
