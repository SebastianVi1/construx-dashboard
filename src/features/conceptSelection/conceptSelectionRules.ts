import { formatMessage, type Messages } from '../../i18n'
import { ApiError } from '../../lib/http'
import type { Concepto } from '../conceptos/conceptosApi'
import { canPerform, type MyAccess } from '../permissions/can'
import { taskConceptErrorText } from '../tasks/taskConceptRules'
import type { SelectionPreview, SelectionRequest } from './conceptSelectionApi'

/** A selection holds at most this many concepts (contract §5.1). */
export const SELECTION_LIMIT = 200

/** A Subpartida name is a task name: at most 160 characters. */
export const SUBPARTIDA_NAME_MAX = 160

/** A chosen concept with the company price the search answered and its quantity as typed. */
export type SelectedConcept = Pick<
  Concepto,
  'codigo' | 'descripcion' | 'unidad' | 'grupo' | 'source' | 'price' | 'priceSource'
> & { quantity: string }

/** Names typed for the Subpartidas, by group key; a Group without an entry keeps its default name. */
export type SubpartidaNames = Readonly<Record<string, string>>

/** One future Subpartida: a Group (null for Ungrouped) and its concepts in the order they were added. */
export type SelectionGroup = { key: string; grupo: string | null; items: SelectedConcept[] }

/** The key a Group's name is stored under; Groups are three digits, so `''` is free for Ungrouped. */
export function groupKey(grupo: string | null): string {
  return grupo ?? ''
}

export function isFull(items: readonly SelectedConcept[]): boolean {
  return items.length >= SELECTION_LIMIT
}

/** Append a concept with quantity 1; the same list when it is already chosen or the selection is full. */
export function addConcept(items: SelectedConcept[], concepto: Concepto): SelectedConcept[] {
  if (isFull(items) || items.some((item) => item.codigo === concepto.codigo)) return items
  const { codigo, descripcion, unidad, grupo, source, price, priceSource } = concepto
  return [...items, { codigo, descripcion, unidad, grupo, source, price, priceSource, quantity: '1' }]
}

export function removeConcept(items: SelectedConcept[], codigo: string): SelectedConcept[] {
  return items.filter((item) => item.codigo !== codigo)
}

export function changeQuantity(items: SelectedConcept[], codigo: string, quantity: string): SelectedConcept[] {
  return items.map((item) => (item.codigo === codigo ? { ...item, quantity } : item))
}

/** A typed quantity as the server takes it: greater than 0, up to 12 integer digits and 6 decimals; else null. */
export function selectionQuantity(raw: string): number | null {
  const text = raw.trim()
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(text)) return null
  const value = Number(text)
  return value > 0 ? value : null
}

/** The selection as the server will group it: Groups ascending, Ungrouped last, adding order inside (§5.3). */
export function groupSelection(items: readonly SelectedConcept[]): SelectionGroup[] {
  const byKey = new Map<string, SelectionGroup>()
  for (const item of items) {
    const key = groupKey(item.grupo)
    const group = byKey.get(key)
    if (group) group.items.push(item)
    else byKey.set(key, { key, grupo: item.grupo, items: [item] })
  }
  return [...byKey.values()].toSorted((a, b) => {
    if (a.grupo === null) return 1
    if (b.grupo === null) return -1
    return a.grupo.localeCompare(b.grupo)
  })
}

/** The name a Subpartida shows: what was typed, else its Group code, else "Ungrouped" in the user's language. */
export function subpartidaName(grupo: string | null, names: SubpartidaNames, messages: Messages): string {
  const typed = names[groupKey(grupo)]
  if (typed !== undefined) return typed
  return grupo ?? messages.selection.ungrouped
}

export type SelectionIssues = {
  /** By concept code. */
  quantities: Record<string, string>
  /** By group key. */
  names: Record<string, string>
}

/** The messages of the invalid quantities and Subpartida names; both empty when the selection can be sent. */
export function selectionIssues(
  items: readonly SelectedConcept[],
  names: SubpartidaNames,
  messages: Messages,
): SelectionIssues {
  const t = messages.selection
  const issues: SelectionIssues = { quantities: {}, names: {} }
  for (const item of items) {
    if (selectionQuantity(item.quantity) === null) issues.quantities[item.codigo] = t.quantityInvalid
  }
  for (const group of groupSelection(items)) {
    const name = subpartidaName(group.grupo, names, messages).trim()
    if (!name) issues.names[group.key] = t.nameRequired
    else if (name.length > SUBPARTIDA_NAME_MAX) issues.names[group.key] = t.nameTooLong
  }
  return issues
}

function hasIssues(issues: SelectionIssues): boolean {
  return Object.keys(issues.quantities).length > 0 || Object.keys(issues.names).length > 0
}

/**
 * The preview and confirm body, or null while the selection is empty or invalid. Every Subpartida's visible name is
 * sent, so "Ungrouped" arrives in the user's language and the server never picks a default (§7.1).
 */
export function selectionBody(
  items: readonly SelectedConcept[],
  names: SubpartidaNames,
  messages: Messages,
): SelectionRequest | null {
  if (items.length === 0 || hasIssues(selectionIssues(items, names, messages))) return null
  return {
    items: items.map((item) => ({ conceptoCodigo: item.codigo, quantity: selectionQuantity(item.quantity) ?? 1 })),
    subpartidas: groupSelection(items).map((group) => ({
      grupo: group.grupo,
      name: subpartidaName(group.grupo, names, messages).trim(),
    })),
  }
}

export type BudgetState = 'noBudget' | 'fits' | 'over'

/** How a preview's total stands against the Partida: no budget, fits, or over by `shortfall`. */
export function budgetState(preview: Pick<SelectionPreview, 'partidaBudget' | 'fits'>): BudgetState {
  if (preview.partidaBudget === null) return 'noBudget'
  return preview.fits ? 'fits' : 'over'
}

function problemStrings(error: ApiError, name: string): string[] {
  const value = error.problem[name]
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

/** The bilingual message for a failed preview or confirm, from the problem `code` first and the status second. */
export function selectionErrorText(error: unknown, messages: Messages, money: (amountMxn: number) => string): string {
  const t = messages.selection
  if (!(error instanceof ApiError)) return t.errors.failed
  switch (error.code) {
    case 'DUPLICATE_SELECTION_CONCEPT':
      return t.errors.duplicate
    case 'UNKNOWN_CONCEPTO': {
      const codes = problemStrings(error, 'conceptoCodigos')
      const first = error.problemString('conceptoCodigo')
      return formatMessage(t.errors.unknown, { codes: (codes.length > 0 ? codes : first ? [first] : []).join(', ') })
    }
    case 'BUDGET_EXCEEDED':
      return taskConceptErrorText(error, messages, money)
    case 'BUDGET_PARENT_MISSING':
      return t.noBudget
  }
  if (error.status === 503) return messages.insumos.unavailable
  if (error.status === 403) return t.forbidden
  if (error.status === 404) return t.errors.notFound
  if (error.status === 400) return t.errors.invalid
  return t.errors.failed
}

/** BUILD_FROM_CONCEPTS on this Site: the entry point and the page. The server checks it again. */
export function canBuildFromConcepts(access: MyAccess | null, siteId: string, onSite: boolean | undefined): boolean {
  return canPerform(access, 'BUILD_FROM_CONCEPTS', siteId, { onSite })
}

/** What a confirm leaves for the Partida page to announce. */
export type SavedSelection = { taskCount: number; subpartidaCount: number }

export function selectionCreatedText(saved: SavedSelection, messages: Messages): string {
  return formatMessage(messages.selection.created, { count: saved.taskCount, subpartidas: saved.subpartidaCount })
}

/** The selection page of a Partida; `returnTo` is where it goes back after creating or cancelling. */
export function conceptSelectionPath(siteId: string, goalId: string, returnTo: string): string {
  const part = encodeURIComponent
  return `/sites/${part(siteId)}/phases/${part(goalId)}/concept-selection?${new URLSearchParams({ returnTo })}`
}
