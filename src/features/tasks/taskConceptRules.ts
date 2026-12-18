import { formatMessage, type Messages } from '../../i18n'
import { ApiError } from '../../lib/http'
import { PESOS, type MoneyConversion } from '../../currency'
import type { Concepto } from '../conceptos/conceptosApi'
import { priceRequest, quantityValue, type PriceAction } from '../conceptos/conceptosRules'
import { allocationIssue, amountIssue, budgetToInput } from '../sites/budgetRules'
import { canPerform, type MyAccess } from '../permissions/can'
import type {
  NewTaskConcept,
  NewTaskConceptLine,
  TaskConceptLine,
  TaskConceptLinePatch,
  TaskConceptPatch,
  TaskConceptView,
  TaskPriceMode,
} from './taskConceptApi'
import { taskErrorKind, type Task } from './tasksApi'

/** A task holds at most this many insumo lines (contract §2.2); the server sends the real `limit`. */
export const TASK_CONCEPT_LINE_LIMIT = 200

export type TaskConceptErrorKind =
  | 'budgetExceeded'
  | 'budgetParentMissing'
  | 'unitPriceRequired'
  | 'conceptHasNoPrice'
  | 'catalogConceptGone'
  | 'notLinked'
  | 'conceptExists'
  | 'taskHasChildren'
  | 'taskHasConcept'
  | 'budgetFromConcept'
  | 'unknownConcepto'
  | 'unknownInsumo'
  | 'duplicateLine'
  | 'lineLimit'
  | 'manualPriceRequired'
  | 'descriptionFromConcept'
  | 'unavailable'
  | 'forbidden'
  | 'notFound'
  | 'conflict'
  | 'invalid'
  | 'session'
  | 'failed'

const kindByCode: Readonly<Record<string, TaskConceptErrorKind>> = {
  BUDGET_EXCEEDED: 'budgetExceeded',
  BUDGET_PARENT_MISSING: 'budgetParentMissing',
  UNIT_PRICE_REQUIRED: 'unitPriceRequired',
  CONCEPT_HAS_NO_PRICE: 'conceptHasNoPrice',
  CATALOG_CONCEPT_GONE: 'catalogConceptGone',
  TASK_CONCEPT_NOT_LINKED: 'notLinked',
  TASK_CONCEPT_EXISTS: 'conceptExists',
  TASK_HAS_CHILDREN: 'taskHasChildren',
  TASK_HAS_CONCEPT: 'taskHasConcept',
  BUDGET_FROM_CONCEPT: 'budgetFromConcept',
  UNKNOWN_CONCEPTO: 'unknownConcepto',
  UNKNOWN_INSUMO: 'unknownInsumo',
  DUPLICATE_LINE: 'duplicateLine',
  DESCRIPTION_FROM_CONCEPT: 'descriptionFromConcept',
  TASK_CONCEPT_LINE_LIMIT: 'lineLimit',
  MANUAL_PRICE_REQUIRED: 'manualPriceRequired',
}

/** What went wrong with a concept request: the problem `code` first, the status second. */
export function taskConceptErrorKind(error: unknown): TaskConceptErrorKind {
  if (!(error instanceof ApiError)) return 'failed'
  const known = error.code === undefined ? undefined : kindByCode[error.code]
  if (known) return known
  if (error.status === 503) return 'unavailable'
  if (error.status === 401) return 'session'
  if (error.status === 403) return 'forbidden'
  if (error.status === 404) return 'notFound'
  if (error.status === 409) return 'conflict'
  if (error.status === 400) return 'invalid'
  return 'failed'
}

/**
 * The bilingual message for a failed concept request. `BUDGET_EXCEEDED` says how much is missing from the problem's
 * `shortfall` and `available` (shown in the display currency through `money`); 503 reuses the insumos text.
 */
export function taskConceptErrorText(error: unknown, messages: Messages, money: (amountMxn: number) => string): string {
  const t = messages.tasks.concept.errors
  const kind = taskConceptErrorKind(error)
  const problem = error instanceof ApiError ? error : null
  switch (kind) {
    case 'unavailable':
      return messages.insumos.unavailable
    case 'budgetExceeded': {
      const shortfall = problem?.problemNumber('shortfall')
      const available = problem?.problemNumber('available')
      if (shortfall === undefined || available === undefined) return messages.tasks.budget.error.budgetExceeded
      return formatMessage(t.budgetExceeded, { shortfall: money(shortfall), available: money(available) })
    }
    case 'lineLimit':
      return formatMessage(t.lineLimit, { limit: problem?.problemNumber('limit') ?? TASK_CONCEPT_LINE_LIMIT })
    default:
      return t[kind]
  }
}

/**
 * Why a task create or edit was refused: a description written on a linked task, a task added inside one with a
 * concept, or the task's own error.
 */
export function taskSaveErrorText(error: unknown, messages: Messages): string {
  const kind = taskConceptErrorKind(error)
  if (kind === 'descriptionFromConcept' || kind === 'taskHasConcept') return messages.tasks.concept.errors[kind]
  return messages.tasks.error[taskErrorKind(error)]
}

/** Why a typed task budget was refused: the Partida rule, a budget that comes from a concept, or the task's error. */
export function budgetErrorText(error: unknown, messages: Messages): string {
  const t = messages.tasks
  if (taskConceptErrorKind(error) === 'budgetFromConcept') return t.concept.errors.budgetFromConcept
  const allocation = allocationIssue(error)
  if (allocation) return t.budget.error[allocation]
  const kind = taskErrorKind(error)
  return kind === 'afterPhase' || kind === 'invalid' ? t.budget.error.invalid : t.error[kind]
}

export type TaskConceptActions = {
  /** VIEW_PRICES: the concept section and the tag. */
  view: boolean
  /** VIEW_PRICES and VIEW_BUDGET: the quantity, the Planned cost and planned against spent. */
  seePlanned: boolean
  /** Link, change, refresh, unlink, remove and every line or price change, on a task without child tasks. */
  edit: boolean
}

/**
 * What the concept UI offers (contract §6.1). The four permissions exist only at ORGANIZATION scope. `edit` is built
 * on `seePlanned`, so a writer always sees what they change; the server still checks every request.
 */
export function taskConceptActions(access: MyAccess | null, task: Pick<Task, 'hasChildren'>): TaskConceptActions {
  const view = canPerform(access, 'VIEW_PRICES')
  const seePlanned = view && canPerform(access, 'VIEW_BUDGET')
  const edit =
    seePlanned &&
    canPerform(access, 'MANAGE_PRICES') &&
    canPerform(access, 'MANAGE_BUDGET') &&
    task.hasChildren !== true
  return { view, seePlanned, edit }
}

/** Decimals the server keeps: quantities up to 6 (`numeric(18,6)`), money 2. */
const QUANTITY_SCALE = 6
const MONEY_SCALE = 2

/** A number as an exact integer count of 10^-scale units, from its decimal text so binary noise does not leak in. */
function scaled(value: number, scale: number): bigint {
  return BigInt(value.toFixed(scale).replace('.', ''))
}

/** `units` (at `scale` decimals) rounded HALF_UP, away from zero, to cents, as a JS number. */
function toCents(units: bigint, scale: number): number {
  const divisor = 10n ** BigInt(scale - MONEY_SCALE)
  const negative = units < 0n
  const magnitude = negative ? -units : units
  const cents = (magnitude + divisor / 2n) / divisor
  return Number(negative ? -cents : cents) / 100
}

/** Money rounded HALF_UP to cents, as the server's `setScale(2, HALF_UP)`: 1.005 is 1.01. */
export function roundMoney(amount: number): number {
  return toCents(scaled(amount, QUANTITY_SCALE), QUANTITY_SCALE)
}

/** `round2(quantity × price)` computed exactly: the server's rule for a line amount and for the Planned cost (§4). */
function times(quantity: number, price: number): number {
  return toCents(scaled(quantity, QUANTITY_SCALE) * scaled(price, MONEY_SCALE), QUANTITY_SCALE + MONEY_SCALE)
}

/** A line's amount: quantity × unit cost, rounded per line. */
export function lineAmount(quantity: number, unitCost: number): number {
  return times(quantity, unitCost)
}

/** The Planned cost a quantity and unit price give; a preview only, the server stays the judge. */
export function plannedCostPreview(quantity: number, unitPrice: number): number {
  return times(quantity, unitPrice)
}

/**
 * The `PATCH T/concept` body a price action sends, with the conceptos rule (`conceptos.md` §5): `'reveal'` when
 * manual is chosen with no stored price (only the field opens), null when the mode is already in use.
 */
export function taskPriceRequest(
  current: { priceMode: TaskPriceMode; manualUnitPrice: number | null },
  action: PriceAction,
): Pick<TaskConceptPatch, 'priceMode' | 'manualUnitPrice'> | 'reveal' | null {
  const request = priceRequest({ priceMode: current.priceMode, manualPrice: current.manualUnitPrice }, action)
  if (request === null || request === 'reveal') return request
  return request.manualPrice === undefined
    ? { priceMode: request.mode }
    : { priceMode: request.mode, manualUnitPrice: request.manualPrice }
}

/** Text limits of a Task concept and its lines (contract §3.2, §3.8). */
export const CONCEPT_TEXT_LIMITS = { description: 2000, unit: 20 } as const

/** Where the task's description comes from (contract §6.2): typed, or the Catalog concept's, never both. */
export type DescriptionSource = 'write' | 'catalog'

/** How the budget of a task without a Task concept is set; with the catalog source it is the concept's. */
export type BudgetSource = 'none' | 'typed' | 'insumos'

/** The catalog concept picked in the search, with the company price the search answered. */
export type PickedConcept = Pick<Concepto, 'codigo' | 'descripcion' | 'unidad' | 'price' | 'priceSource'>

/**
 * One insumo line kept on the page until Save: a catalog Insumo (code set, copied values shown) with a quantity, or a
 * hand line. Values are already validated; `unitCost` is MXN. Only the code and quantity of a catalog line are sent.
 */
export type DraftLine = {
  id: string
  insumoCodigo: string | null
  description: string
  unit: string
  quantity: number
  unitCost: number
}

/**
 * The Description and Budget inputs of the task page. `price` (the catalog override) and `typedBudget` are typed in
 * the display currency; empty means none. Nothing is sent from the draft until the page saves.
 */
export type ConceptDraft = {
  descriptionSource: DescriptionSource
  picked: PickedConcept | null
  quantity: string
  price: string
  budgetSource: BudgetSource
  typedBudget: string
  lines: DraftLine[]
}

export const emptyConceptDraft: ConceptDraft = {
  descriptionSource: 'write',
  picked: null,
  quantity: '',
  price: '',
  budgetSource: 'none',
  typedBudget: '',
  lines: [],
}

/** The draft an edit starts from: a task's own budget is "typed by hand", no budget is "No budget". */
export function initialConceptDraft(
  task: { allocatedBudget: number | null } | undefined,
  money: MoneyConversion = PESOS,
): ConceptDraft {
  if (!task || task.allocatedBudget === null) return emptyConceptDraft
  return { ...emptyConceptDraft, budgetSource: 'typed', typedBudget: budgetToInput(task.allocatedBudget, money) }
}

/** A catalog Insumo picked in the search, as a draft line; a missing cost is copied as 0.00, as the server does. */
export function draftLineOf(
  insumo: { codigo: string; descripcion: string; unidad: string; costo: number | null },
  quantity: number,
  id: string,
): DraftLine {
  return { id, insumoCodigo: insumo.codigo, description: insumo.descripcion, unit: insumo.unidad, quantity, unitCost: insumo.costo ?? 0 }
}

/** A hand line as `handLineBody` builds it (validated, trimmed, cost in pesos), as a draft line. */
export function handDraftLine(line: HandLineBody, id: string): DraftLine {
  const { description, unit, quantity, unitCost } = line
  return { id, insumoCodigo: null, description, unit, quantity, unitCost }
}

/** A draft line as the line a view would hold, with its amount, so the lines table draws both alike. */
export function draftLineRow(line: DraftLine): TaskConceptLine {
  return {
    ...line,
    source: line.insumoCodigo === null ? 'HAND' : 'CATALOG',
    amount: lineAmount(line.quantity, line.unitCost),
  }
}

export type ConceptDraftField = 'picked' | 'quantity' | 'price' | 'typedBudget' | 'lines'

export type ConceptDraftErrors = Partial<Record<ConceptDraftField, string>>

/** Id of the input that holds each draft field, for focusing the first invalid one after a failed save. */
export const conceptFieldIds: Record<ConceptDraftField, string> = {
  picked: 'field-conceptSearch',
  quantity: 'field-conceptQuantity',
  price: 'field-conceptPrice',
  typedBudget: 'field-taskBudget',
  lines: 'task-draft-lines',
}

/** Order in which a failed save focuses the draft inputs. */
export const conceptFieldOrder: ConceptDraftField[] = ['picked', 'quantity', 'price', 'typedBudget', 'lines']

type ConceptValidation = Messages['tasks']['concept']['validation']

/** Whether the picked concept has no company price, so a typed one is required. */
function needsPrice(picked: PickedConcept | null): boolean {
  return picked !== null && (picked.priceSource === 'NONE' || picked.price === null)
}

/** A required text: trimmed, 1..max characters. */
function textIssue(raw: string, max: number, required: string, tooLong: string): string | undefined {
  const value = raw.trim()
  if (!value) return required
  return value.length > max ? tooLong : undefined
}

/** A price typed in the display currency: 0 or more, cents, below the server cap once in pesos. */
export function priceIssue(
  raw: string,
  v: ConceptValidation,
  money: MoneyConversion = PESOS,
): string | undefined {
  const issue = amountIssue(raw, { allowZero: true, money })
  if (issue === null) return undefined
  if (issue === 'required') return v.priceRequired
  return issue === 'max' ? v.priceMax : v.priceInvalid
}

/** The messages of the invalid draft inputs; empty when the page can save it. */
export function conceptDraftErrors(
  draft: ConceptDraft,
  messages: Messages,
  money: MoneyConversion = PESOS,
): ConceptDraftErrors {
  const v = messages.tasks.concept.validation
  const errors: ConceptDraftErrors = {}
  if (draft.descriptionSource === 'catalog') {
    if (draft.picked === null) errors.picked = v.pickConcept
    if (quantityValue(draft.quantity) === null) errors.quantity = v.quantity
    if (draft.price.trim() || needsPrice(draft.picked)) errors.price = priceIssue(draft.price, v, money)
  } else if (draft.budgetSource === 'typed') {
    const issue = amountIssue(draft.typedBudget, { allowZero: true, money })
    if (issue) errors.typedBudget = messages.sites.budget.validation[issue]
  } else if (draft.budgetSource === 'insumos' && draft.lines.length === 0) {
    errors.lines = messages.tasks.form.insumosRequired
  }
  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message !== undefined))
}

/** A draft line as an entry of `lines` in `POST T/concept`: a catalog line sends only its code and quantity. */
function draftLineBody(line: DraftLine): NewTaskConceptLine {
  if (line.insumoCodigo !== null) return { insumoCodigo: line.insumoCodigo, quantity: line.quantity }
  return { insumoCodigo: null, description: line.description, unit: line.unit, quantity: line.quantity, unitCost: line.unitCost }
}

/**
 * The `POST T/concept` body of a valid draft (prices in pesos): `{ conceptoCodigo, quantity, manualUnitPrice? }` for
 * the catalog source, `{ conceptoCodigo: null, lines }` for "From insumos", null otherwise. It never sends a
 * description, a unit or a quantity without a code (the server takes the lump defaults, T11).
 */
export function conceptDraftBody(draft: ConceptDraft, money: MoneyConversion = PESOS): NewTaskConcept | null {
  if (draft.descriptionSource === 'catalog') {
    const quantity = quantityValue(draft.quantity)
    if (draft.picked === null || quantity === null) return null
    const price = draft.price.trim() ? { manualUnitPrice: money.toMxn(Number(draft.price.trim())) } : {}
    return { conceptoCodigo: draft.picked.codigo, quantity, ...price }
  }
  if (draft.budgetSource !== 'insumos' || draft.lines.length === 0) return null
  return { conceptoCodigo: null, lines: draft.lines.map(draftLineBody) }
}

/**
 * The budget the draft would give the task, in pesos; a preview only, the server stays the judge. The catalog source
 * is `round2(quantity × unit price)` (the typed price wins, then the company price); "From insumos" is the sum of the
 * rounded line amounts (the lump's quantity is 1); "Typed by hand" is the typed amount. Null while it is unknown.
 */
export function draftPlannedCost(draft: ConceptDraft, money: MoneyConversion = PESOS): number | null {
  if (draft.descriptionSource === 'catalog') {
    const quantity = quantityValue(draft.quantity)
    if (quantity === null) return null
    const typed = draft.price.trim()
    if (typed) return amountIssue(typed, { allowZero: true, money }) ? null : plannedCostPreview(quantity, money.toMxn(Number(typed)))
    if (draft.picked === null || needsPrice(draft.picked)) return null
    return plannedCostPreview(quantity, draft.picked.price ?? 0)
  }
  if (draft.budgetSource === 'typed') {
    return amountIssue(draft.typedBudget, { allowZero: true, money }) ? null : roundMoney(money.toMxn(Number(draft.typedBudget.trim())))
  }
  if (draft.budgetSource === 'insumos') {
    return roundMoney(draft.lines.reduce((sum, line) => sum + lineAmount(line.quantity, line.unitCost), 0))
  }
  return null
}

/**
 * A lump Task concept (T11): unlinked with quantity 1, priced by its lines or a typed budget; its quantity, Unit and
 * description are never shown. Only meaningful with `seePlanned` (writers always have it): otherwise the quantity is
 * null and this is false.
 */
export function isLump(view: Pick<TaskConceptView, 'linked' | 'quantity'>): boolean {
  return !view.linked && view.quantity === 1
}

/**
 * What the Partida has left for this task: its `unallocated` plus the budget the task already holds, which the
 * Planned cost replaces. Null when the Partida has no budget or the caller cannot see it.
 */
export function availableForTask(
  goal: { unallocated: number | null },
  task?: { allocatedBudget: number | null },
): number | null {
  if (goal.unallocated === null) return null
  return roundMoney(goal.unallocated + (task?.allocatedBudget ?? 0))
}

/** How far the Planned cost goes beyond what is available, or null when it fits or either is unknown. */
export function overrun(plannedCost: number | null, available: number | null): number | null {
  if (plannedCost === null || available === null || plannedCost <= available) return null
  return roundMoney(plannedCost - available)
}

/** The inputs of a hand-made line, or of editing any line. `unitCost` is typed in the display currency. */
export type LineDraft = { description: string; unit: string; quantity: string; unitCost: string }

export type LineDraftErrors = Partial<Record<keyof LineDraft, string>>

export const emptyLineDraft: LineDraft = { description: '', unit: '', quantity: '', unitCost: '' }

/** The messages of the invalid line inputs; empty when the line can be sent. */
export function lineDraftErrors(draft: LineDraft, v: ConceptValidation, money: MoneyConversion = PESOS): LineDraftErrors {
  const errors: LineDraftErrors = {
    description: textIssue(draft.description, CONCEPT_TEXT_LIMITS.description, v.descriptionRequired, v.descriptionMax),
    unit: textIssue(draft.unit, CONCEPT_TEXT_LIMITS.unit, v.unitRequired, v.unitMax),
    quantity: quantityValue(draft.quantity) === null ? v.quantity : undefined,
    unitCost: priceIssue(draft.unitCost, v, money),
  }
  return Object.fromEntries(Object.entries(errors).filter(([, message]) => message !== undefined))
}

/** A line typed by hand, as `POST T/concept/lines` and the `lines` of `POST T/concept` take it. */
export type HandLineBody = Extract<NewTaskConceptLine, { insumoCodigo: null }>

/** The `POST T/concept/lines` body of a valid hand-made line. */
export function handLineBody(draft: LineDraft, money: MoneyConversion = PESOS): HandLineBody {
  return {
    insumoCodigo: null,
    description: draft.description.trim(),
    unit: draft.unit.trim(),
    quantity: Number(draft.quantity),
    unitCost: money.toMxn(Number(draft.unitCost.trim())),
  }
}

/** A line's stored values as edit inputs, the cost in the display currency with cents. */
export function lineDraftOf(line: TaskConceptLine, money: MoneyConversion = PESOS): LineDraft {
  return {
    description: line.description,
    unit: line.unit,
    quantity: line.quantity === null ? '' : String(line.quantity),
    unitCost: money.fromMxn(line.unitCost).toFixed(2),
  }
}

/**
 * The `PATCH` body of a valid line edit with only the changed fields; empty when nothing changed. The cost is compared
 * in the typed currency, so an untouched dollar amount is not resent with a rounding drift.
 */
export function lineEditPatch(line: TaskConceptLine, draft: LineDraft, money: MoneyConversion = PESOS): TaskConceptLinePatch {
  const patch: TaskConceptLinePatch = {}
  const description = draft.description.trim()
  const unit = draft.unit.trim()
  const quantity = Number(draft.quantity)
  const cost = draft.unitCost.trim()
  if (description !== line.description) patch.description = description
  if (unit !== line.unit) patch.unit = unit
  if (quantity !== line.quantity) patch.quantity = quantity
  if (Number(cost) !== Number(money.fromMxn(line.unitCost).toFixed(2))) patch.unitCost = money.toMxn(Number(cost))
  return patch
}

/**
 * The task as a concept write leaves it, so the page and the tree stay truthful without another request: the
 * Planned cost is its budget (T2), a linked concept's description is its description (T10), and the summary mirrors
 * the view.
 */
export function taskWithConcept(task: Task, view: TaskConceptView): Task {
  return {
    ...task,
    hasConcept: true,
    conceptAwaitingPrice: view.awaitingPrice,
    // A linked concept's description is the task's (T10): the server copied it on link, change and refresh.
    description: view.linked ? view.description : task.description,
    allocatedBudget: view.plannedCost ?? task.allocatedBudget,
    concept: {
      catalogConceptCode: view.catalogConceptCode,
      description: view.description,
      unit: view.unit,
      quantity: view.quantity,
      priceMode: view.priceMode,
      unitPrice: view.unitPrice,
      plannedCost: view.plannedCost,
      lineCount: view.lines.length,
      awaitingPrice: view.awaitingPrice,
    },
  }
}

/** The task after its concept was removed: it keeps its last budget, now a plain manual one. */
export function taskWithoutConcept(task: Task): Task {
  return { ...task, hasConcept: false, concept: null, conceptAwaitingPrice: false }
}

/** The note about analysis lines not copied on a link or refresh (singular or plural), or null when all were copied. */
export function skippedText(codes: readonly string[], messages: Messages): string | null {
  if (codes.length === 0) return null
  const t = messages.tasks.concept
  return formatMessage(codes.length === 1 ? t.skippedOne : t.skippedMany, { count: codes.length, codes: codes.join(', ') })
}

/** Which figures the concept section draws. */
export type ConceptDisplay = {
  quantity: boolean
  editQuantity: boolean
  plannedCost: boolean
  execution: boolean
  unitPrice: boolean
  linesCost: boolean
  /** The quantity and amount columns of the lines table. */
  lineQuantity: boolean
  lineAmount: boolean
}

/**
 * The section's display rule (contract §6.1, §6.2): the quantity, its field, the Planned cost and planned against
 * spent need `seePlanned` and a value from the server. Every other figure is drawn only when the server sent it: an
 * unlinked concept read without VIEW_BUDGET has no price, lines cost, line quantity or amount (T12). Nothing is
 * derived from quantity × price, and nothing hidden leaves a placeholder.
 */
export function conceptDisplay(
  view: Pick<TaskConceptView, 'quantity' | 'plannedCost' | 'execution' | 'unitPrice' | 'linesCost' | 'lines'>,
  actions: TaskConceptActions,
): ConceptDisplay {
  const quantity = actions.seePlanned && view.quantity !== null
  return {
    quantity,
    editQuantity: quantity && actions.edit,
    plannedCost: actions.seePlanned && view.plannedCost !== null,
    execution: actions.seePlanned && view.execution !== null,
    unitPrice: view.unitPrice !== null,
    linesCost: view.linesCost !== null,
    lineQuantity: view.lines.every((line) => line.quantity !== null),
    lineAmount: view.lines.every((line) => line.amount !== null),
  }
}
