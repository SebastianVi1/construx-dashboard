import { z } from 'zod'
import { ApiError, deleteJson, getJson, sendJson, sendWithCsrf } from '../../lib/http'
import { goalPath } from '../goals/goalsApi'

/**
 * A leaf task's Task concept (`construx/docs/task-concepts.md`, ADR 0021): a frozen copy of a Catalog concept, or a
 * hand-made one, with its own insumo lines. Its Planned cost is the task's budget. Catalog codes may hold spaces or
 * `/`, so they travel only in request bodies, never in a path. Every write answers the whole view (DELETE of the
 * concept answers 204). Money is MXN at scale 2.
 */

/** Where the unit price comes from: the sum of the line amounts, or the Manual unit price. Same values as conceptos. */
export const taskPriceModeSchema = z.enum(['ANALYSIS', 'MANUAL'])

export type TaskPriceMode = z.infer<typeof taskPriceModeSchema>

/** Planned against spent for the task; the whole block is null without VIEW_BUDGET. */
export const executionSchema = z.object({
  planned: z.number(),
  spent: z.number(),
  /** Planned minus spent, negative on an overrun. */
  remaining: z.number(),
  /** Percent of the Planned cost spent, one decimal; null when the Planned cost is 0.00. */
  budgetExecution: z.number().nullable(),
})

export type Execution = z.infer<typeof executionSchema>

export const taskConceptLineSchema = z.object({
  id: z.string().min(1),
  /** The Insumo it was copied from; null for a line typed by hand. */
  insumoCodigo: z.string().nullable(),
  source: z.enum(['CATALOG', 'HAND']),
  description: z.string(),
  unit: z.string(),
  /** Null without VIEW_BUDGET on an unlinked concept (T12). */
  quantity: z.number().nullable(),
  unitCost: z.number(),
  /** Null without VIEW_BUDGET on an unlinked concept (T12). */
  amount: z.number().nullable(),
})

export type TaskConceptLine = z.infer<typeof taskConceptLineSchema>

/**
 * `TaskConceptView`, the body of every read and write. Keys are always present. Without VIEW_BUDGET, `quantity`,
 * `plannedCost` and `execution` are null, so the total is never shown to that caller; on an unlinked concept
 * `manualUnitPrice`, `linesCost`, `unitPrice` and each line's `quantity` and `amount` are null too (T12), because with
 * quantity 1 they add up to the budget.
 */
export const taskConceptViewSchema = z.object({
  activityId: z.string().min(1),
  /** The linked Catalog concept; null when hand-made or unlinked. */
  catalogConceptCode: z.string().nullable(),
  linked: z.boolean(),
  description: z.string(),
  unit: z.string(),
  quantity: z.number().nullable(),
  priceMode: taskPriceModeSchema,
  /** The stored typed price, kept in both modes; null when none was ever stored. */
  manualUnitPrice: z.number().nullable(),
  linesCost: z.number().nullable(),
  unitPrice: z.number().nullable(),
  plannedCost: z.number().nullable(),
  lines: z.array(taskConceptLineSchema),
  /** On a link or refresh: analysis lines not copied because their Insumo left the catalog. Otherwise empty. */
  skippedInsumoCodes: z.array(z.string()),
  execution: executionSchema.nullable(),
  /** Analysis mode with no lines: created at 0.00 (a Concept selection of an unpriced concept) until priced. */
  awaitingPrice: z.boolean().default(false),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type TaskConceptView = z.infer<typeof taskConceptViewSchema>

/** The concept summary in every task response; the object is null without VIEW_PRICES. */
export const taskConceptSummarySchema = z.object({
  catalogConceptCode: z.string().nullable(),
  description: z.string(),
  unit: z.string(),
  quantity: z.number().nullable(),
  priceMode: taskPriceModeSchema,
  /** Null without VIEW_BUDGET when the concept is unlinked (T12). */
  unitPrice: z.number().nullable(),
  plannedCost: z.number().nullable(),
  lineCount: z.number().int().nonnegative(),
  awaitingPrice: z.boolean().default(false),
})

export type TaskConceptSummary = z.infer<typeof taskConceptSummarySchema>

/** Where a task lives; the same shape as `PhaseRef` in `tasksApi`. */
type TaskRef = { organizationId: string; siteId: string; goalId: string }

/** `POST T/concept/lines`: a catalog line copies description, unit and cost; a hand line types them. */
export type NewTaskConceptLine =
  | { insumoCodigo: string; quantity: number }
  | { insumoCodigo: null; description: string; unit: string; quantity: number; unitCost: number }

/**
 * `POST T/concept`, prices in MXN. From the catalog (the server copies the description, into the task too, and the
 * unit); a lump from insumos (`{ conceptoCodigo: null, lines }`: quantity 1, unit LOTE, both hidden, T11); or by hand
 * for API clients. The dashboard sends only the first two.
 */
export type NewTaskConcept =
  | { conceptoCodigo: string; quantity: number; manualUnitPrice?: number }
  | { conceptoCodigo: null; description?: string; unit?: string; quantity?: number; manualUnitPrice?: number; lines?: NewTaskConceptLine[] }

/** `PATCH T/concept`: a missing field keeps the stored value. */
export type TaskConceptPatch = {
  quantity?: number
  priceMode?: TaskPriceMode
  manualUnitPrice?: number
  description?: string
  unit?: string
}

export type TaskConceptLinePatch = { description?: string; unit?: string; quantity?: number; unitCost?: number }

/** `T`: the task path all concept paths hang from. */
function taskPath(at: TaskRef, taskId: string): string {
  return `${goalPath(at.organizationId, at.siteId, at.goalId)}/activities/${encodeURIComponent(taskId)}`
}

export function taskConceptPath(at: TaskRef, taskId: string): string {
  return `${taskPath(at, taskId)}/concept`
}

function linePath(at: TaskRef, taskId: string, lineId: string): string {
  return `${taskConceptPath(at, taskId)}/lines/${encodeURIComponent(lineId)}`
}

/** A DELETE that answers 200 with the view, unlike most deletes. */
async function deleteForView(path: string): Promise<TaskConceptView> {
  const data = await sendWithCsrf('delete', path, undefined, 200)
  const parsed = taskConceptViewSchema.safeParse(data)
  if (!parsed.success) throw new ApiError(200)
  return parsed.data
}

export function getTaskConcept(at: TaskRef, taskId: string): Promise<TaskConceptView> {
  return getJson(taskConceptPath(at, taskId), taskConceptViewSchema)
}

export function createTaskConcept(at: TaskRef, taskId: string, body: NewTaskConcept): Promise<TaskConceptView> {
  return sendJson('post', taskConceptPath(at, taskId), body, 201, taskConceptViewSchema)
}

export function updateTaskConcept(at: TaskRef, taskId: string, patch: TaskConceptPatch): Promise<TaskConceptView> {
  return sendJson('patch', taskConceptPath(at, taskId), patch, 200, taskConceptViewSchema)
}

/**
 * Link or change the Catalog concept: the code and the description change (the task's description too, T10); the
 * unit, quantity, prices and lines stay until a refresh.
 */
export function linkTaskConcept(at: TaskRef, taskId: string, conceptoCodigo: string): Promise<TaskConceptView> {
  return sendJson('put', `${taskConceptPath(at, taskId)}/catalog-link`, { conceptoCodigo }, 200, taskConceptViewSchema)
}

/** Drop the link to the catalog; every value and the budget stay. Idempotent. */
export function unlinkTaskConcept(at: TaskRef, taskId: string): Promise<TaskConceptView> {
  return deleteForView(`${taskConceptPath(at, taskId)}/catalog-link`)
}

/** Re-copy the linked Catalog concept: description, unit, price and all lines are replaced; the quantity stays. */
export function refreshTaskConcept(at: TaskRef, taskId: string): Promise<TaskConceptView> {
  return sendJson('post', `${taskConceptPath(at, taskId)}/refresh`, undefined, 200, taskConceptViewSchema)
}

/** Remove the Task concept and its lines; the task keeps its last budget as a plain manual budget. */
export function removeTaskConcept(at: TaskRef, taskId: string): Promise<void> {
  return deleteJson(taskConceptPath(at, taskId))
}

export function addTaskConceptLine(at: TaskRef, taskId: string, line: NewTaskConceptLine): Promise<TaskConceptView> {
  return sendJson('post', `${taskConceptPath(at, taskId)}/lines`, line, 201, taskConceptViewSchema)
}

export function updateTaskConceptLine(
  at: TaskRef,
  taskId: string,
  lineId: string,
  patch: TaskConceptLinePatch,
): Promise<TaskConceptView> {
  return sendJson('patch', linePath(at, taskId, lineId), patch, 200, taskConceptViewSchema)
}

/** Remove a line; answers 200 with the view, the cost recomputed. */
export function removeTaskConceptLine(at: TaskRef, taskId: string, lineId: string): Promise<TaskConceptView> {
  return deleteForView(linePath(at, taskId, lineId))
}
