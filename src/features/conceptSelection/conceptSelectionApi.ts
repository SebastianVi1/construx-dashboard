import { z } from 'zod'
import { sendJson } from '../../lib/http'
import { conceptSourceSchema } from '../conceptos/conceptosApi'
import { goalPath } from '../goals/goalsApi'
import type { PhaseRef } from '../tasks/tasksApi'

/**
 * A Concept selection (`construx/docs/company-concepts.md` §5, ADR 0022): up to 200 chosen concepts become new
 * Subpartidas of one Partida, one per Group, each concept a Concepto with a frozen Task concept. The preview writes
 * nothing; the confirm is all or nothing and must fit the Partida budget. Codes travel only in the body. Money is MXN.
 */

/** The body of both the preview and the confirm. `grupo: null` names the Ungrouped Subpartida. */
export type SelectionRequest = {
  items: { conceptoCodigo: string; quantity: number }[]
  subpartidas: { grupo: string | null; name: string }[]
}

const previewConceptSchema = z.object({
  codigo: z.string(),
  source: conceptSourceSchema,
  descripcion: z.string(),
  unidad: z.string(),
  quantity: z.number(),
  priceMode: z.enum(['ANALYSIS', 'MANUAL']),
  unitPrice: z.number(),
  plannedCost: z.number(),
  /** No company price: created at 0.00 and flagged until someone prices it. */
  awaitingPrice: z.boolean(),
  skippedInsumoCodes: z.array(z.string()),
})

export type PreviewConcept = z.infer<typeof previewConceptSchema>

export const selectionPreviewSchema = z.object({
  subpartidas: z.array(
    z.object({
      grupo: z.string().nullable(),
      name: z.string(),
      total: z.number(),
      concepts: z.array(previewConceptSchema),
    }),
  ),
  conceptCount: z.number().int(),
  awaitingPriceCount: z.number().int(),
  total: z.number(),
  /** Null when the Partida has no budget: nothing can be created. */
  partidaBudget: z.number().nullable(),
  allocated: z.number(),
  available: z.number().nullable(),
  fits: z.boolean(),
  shortfall: z.number().nullable(),
})

export type SelectionPreview = z.infer<typeof selectionPreviewSchema>

export const selectionResultSchema = z.object({
  subpartidas: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      grupo: z.string().nullable(),
      tasks: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          conceptoCodigo: z.string(),
          plannedCost: z.number(),
          awaitingPrice: z.boolean(),
          skippedInsumoCodes: z.array(z.string()),
        }),
      ),
    }),
  ),
  taskCount: z.number().int(),
  awaitingPriceCount: z.number().int(),
  total: z.number(),
})

export type SelectionResult = z.infer<typeof selectionResultSchema>

function selectionPath(at: PhaseRef): string {
  return `${goalPath(at.organizationId, at.siteId, at.goalId)}/concept-selection`
}

/** The plan the server would build, with its totals against the Partida budget; never refused for the budget. */
export function previewSelection(at: PhaseRef, body: SelectionRequest): Promise<SelectionPreview> {
  return sendJson('post', `${selectionPath(at)}/preview`, body, 200, selectionPreviewSchema)
}

/** Create the Subpartidas and Conceptos in one transaction. */
export function confirmSelection(at: PhaseRef, body: SelectionRequest): Promise<SelectionResult> {
  return sendJson('post', selectionPath(at), body, 201, selectionResultSchema)
}
