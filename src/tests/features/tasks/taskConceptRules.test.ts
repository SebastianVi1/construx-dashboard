import { describe, expect, it } from 'bun:test'
import { messages } from '../../../i18n'
import { ApiError } from '../../../lib/http'
import type { MyAccess } from '../../../features/permissions'
import { taskConceptSummarySchema, taskConceptViewSchema } from '../../../features/tasks/taskConceptApi'
import {
  availableForTask,
  budgetErrorText,
  conceptDisplay,
  conceptDraftBody,
  conceptDraftErrors,
  draftLineOf,
  draftPlannedCost,
  emptyConceptDraft,
  handDraftLine,
  handLineBody,
  initialConceptDraft,
  isLump,
  lineAmount,
  lineDraftErrors,
  lineDraftOf,
  lineEditPatch,
  overrun,
  skippedText,
  plannedCostPreview,
  roundMoney,
  taskConceptActions,
  taskConceptErrorText,
  taskPriceRequest,
  taskSaveErrorText,
  taskWithConcept,
  taskWithoutConcept,
} from '../../../features/tasks/taskConceptRules'
import type { Task } from '../../../features/tasks/tasksApi'

const task: Task = {
  id: 't-1',
  goalId: 'g-1',
  projectId: 'p-1',
  name: 'Trazo y nivelación',
  startAt: '2026-11-20T08:00:00Z',
  dueAt: '2026-12-01T18:00:00Z',
  status: 'TODO',
  completedAt: null,
  assignees: [],
  allocatedBudget: null,
  spent: null,
  parentId: null,
  position: 0,
  hasChildren: false,
  hasConcept: false,
  concept: null,
  conceptAwaitingPrice: false,
}

function role(...actions: string[]): MyAccess {
  return {
    membershipId: 'm-1',
    role: { code: 'X', name: 'X' },
    permissions: actions.map((action) => ({ action, scope: 'ORGANIZATION' as const })),
  }
}

const owner = role('VIEW_PRICES', 'MANAGE_PRICES', 'VIEW_BUDGET', 'MANAGE_BUDGET')
const administrator = role('VIEW_PRICES', 'VIEW_BUDGET')
const member = role('VIEW_PRICES')
const budgetOnly = role('VIEW_BUDGET', 'MANAGE_BUDGET')
const worker = role('VIEW_ACTIVITY')

describe('taskConceptActions', () => {
  it('Owner and Finance see the planned cost and edit a leaf task', () => {
    expect(taskConceptActions(owner, task)).toEqual({ view: true, seePlanned: true, edit: true })
  })

  it('VIEW_PRICES alone reads the concept without the planned cost', () => {
    expect(taskConceptActions(member, task)).toEqual({ view: true, seePlanned: false, edit: false })
  })

  it('VIEW_PRICES and VIEW_BUDGET read everything but cannot edit', () => {
    expect(taskConceptActions(administrator, task)).toEqual({ view: true, seePlanned: true, edit: false })
  })

  it('without VIEW_PRICES nothing shows, whatever budget rights are held', () => {
    expect(taskConceptActions(budgetOnly, task)).toEqual({ view: false, seePlanned: false, edit: false })
    expect(taskConceptActions(worker, task)).toEqual({ view: false, seePlanned: false, edit: false })
    expect(taskConceptActions(null, task)).toEqual({ view: false, seePlanned: false, edit: false })
  })

  it('a task with child tasks cannot take a concept', () => {
    expect(taskConceptActions(owner, { ...task, hasChildren: true }).edit).toBe(false)
  })

  it('MANAGE_PRICES without MANAGE_BUDGET cannot edit', () => {
    expect(taskConceptActions(role('VIEW_PRICES', 'MANAGE_PRICES', 'VIEW_BUDGET'), task).edit).toBe(false)
  })

  it('edit always implies seePlanned', () => {
    const sets = [owner, administrator, member, budgetOnly, worker, role('VIEW_PRICES', 'MANAGE_PRICES', 'MANAGE_BUDGET')]
    for (const access of sets) {
      const actions = taskConceptActions(access, task)
      if (actions.edit) expect(actions.seePlanned).toBe(true)
    }
  })
})

describe('planned cost preview (contract §4)', () => {
  it('rounds quantity × unit price HALF_UP to cents', () => {
    expect(plannedCostPreview(120.5, 4.74)).toBe(571.17)
    expect(plannedCostPreview(100, 9)).toBe(900)
  })

  it('follows the worked example: two lines of 0.33 give 0.66, and 10 units give 6.60, not 6.67', () => {
    const linesCost = lineAmount(0.333, 1) + lineAmount(0.333, 1)
    expect(linesCost).toBe(0.66)
    expect(plannedCostPreview(10, linesCost)).toBe(6.6)
  })

  it('rounds a line amount half up: 0.125 × 1.00 is 0.13', () => {
    expect(lineAmount(0.125, 1)).toBe(0.13)
  })

  it('does not lose a half cent to binary floating point', () => {
    expect(roundMoney(1.005)).toBe(1.01)
    expect(plannedCostPreview(1.5, 0.67)).toBe(1.01)
    expect(plannedCostPreview(0.000001, 0.01)).toBe(0)
  })

  it('keeps six decimals of quantity exact', () => {
    expect(plannedCostPreview(1234567.123456, 1)).toBe(1234567.12)
    expect(plannedCostPreview(0.000005, 1)).toBe(0)
  })
})

/** Pesos as "$1234.50", standing in for `useCurrency().money` in MXN. */
const pesos = (amount: number) => `$${amount.toFixed(2)}`

function problem(status: number, code?: string, extra: Record<string, unknown> = {}) {
  return new ApiError(status, undefined, code, { code, ...extra })
}

describe('taskConceptErrorText', () => {
  it('says how much is missing from a BUDGET_EXCEEDED problem, in English and Spanish', () => {
    const error = problem(400, 'BUDGET_EXCEEDED', { available: 500, shortfall: 400 })
    expect(taskConceptErrorText(error, messages.en, pesos)).toBe(
      'The planned cost does not fit in the Partida: $400.00 missing (available $500.00). Raise the Partida budget or lower the quantity or price.',
    )
    expect(taskConceptErrorText(error, messages.es, pesos)).toBe(
      'El costo planeado no cabe en la partida: faltan $400.00 (disponible $500.00). Aumenta el presupuesto de la partida o baja la cantidad o el precio.',
    )
  })

  it('shows a negative available amount as it came', () => {
    const error = problem(400, 'BUDGET_EXCEEDED', { available: -20, shortfall: 120 })
    expect(taskConceptErrorText(error, messages.en, pesos)).toContain('(available $-20.00)')
  })

  it('falls back to the plain budget message when the amounts are missing', () => {
    expect(taskConceptErrorText(problem(400, 'BUDGET_EXCEEDED'), messages.en, pesos)).toBe(
      messages.en.tasks.budget.error.budgetExceeded,
    )
  })

  const cases: Array<[number, string, string, string]> = [
    [400, 'BUDGET_PARENT_MISSING', "Set this Partida's budget before linking a concept.", 'Define el presupuesto de esta partida antes de vincular un concepto.'],
    [400, 'UNIT_PRICE_REQUIRED', 'This concept has no price. Type a unit price.', 'Este concepto no tiene precio. Escribe un precio unitario.'],
    [409, 'CONCEPT_HAS_NO_PRICE', 'The catalog concept has no price now, so nothing was refreshed.', 'El concepto del catálogo no tiene precio ahora; no se actualizó nada.'],
    [409, 'CATALOG_CONCEPT_GONE', 'This concept is no longer in the catalog. The task keeps its values.', 'Este concepto ya no está en el catálogo. La tarea conserva sus valores.'],
    [409, 'TASK_CONCEPT_NOT_LINKED', "This task's concept is not linked to the catalog.", 'El concepto de esta tarea no está vinculado al catálogo.'],
    [409, 'TASK_CONCEPT_EXISTS', 'This task already has a concept. Reload to see it.', 'Esta tarea ya tiene un concepto. Recarga para verlo.'],
    [409, 'TASK_HAS_CHILDREN', 'Only tasks without tasks inside can have a concept.', 'Solo las tareas sin tareas dentro pueden tener concepto.'],
    [409, 'TASK_HAS_CONCEPT', "Remove this task's concept before adding tasks inside it.", 'Quita el concepto de esta tarea antes de agregarle tareas dentro.'],
    [409, 'BUDGET_FROM_CONCEPT', "This budget comes from the task's concept. Change the quantity or price instead.", 'Este presupuesto viene del concepto de la tarea. Cambia la cantidad o el precio.'],
    [400, 'UNKNOWN_CONCEPTO', 'That concept is not in the catalog.', 'Ese concepto no está en el catálogo.'],
    [400, 'UNKNOWN_INSUMO', 'That insumo is not in the catalog.', 'Ese insumo no está en el catálogo.'],
    [409, 'DUPLICATE_LINE', 'This insumo is already on the task.', 'Este insumo ya está en la tarea.'],
    [400, 'MANUAL_PRICE_REQUIRED', 'Type a manual unit price first.', 'Escribe primero un precio unitario manual.'],
    [409, 'DESCRIPTION_FROM_CONCEPT', 'This description comes from the catalog concept. Unlink the concept to write your own.', 'Esta descripción viene del concepto del catálogo. Desvincula el concepto para escribir la tuya.'],
  ]

  for (const [status, code, en, es] of cases) {
    it(`maps ${code} to its message`, () => {
      expect(taskConceptErrorText(problem(status, code), messages.en, pesos)).toBe(en)
      expect(taskConceptErrorText(problem(status, code), messages.es, pesos)).toBe(es)
    })
  }

  it('fills the line limit from the problem, 200 by default', () => {
    expect(taskConceptErrorText(problem(409, 'TASK_CONCEPT_LINE_LIMIT', { limit: 200 }), messages.en, pesos)).toBe(
      'A task can have at most 200 insumos.',
    )
    expect(taskConceptErrorText(problem(409, 'TASK_CONCEPT_LINE_LIMIT'), messages.es, pesos)).toBe(
      'Una tarea puede tener como máximo 200 insumos.',
    )
  })

  it('reuses the insumos "catalog unavailable" message on 503', () => {
    expect(taskConceptErrorText(problem(503), messages.en, pesos)).toBe(messages.en.insumos.unavailable)
    expect(taskConceptErrorText(problem(503), messages.es, pesos)).toBe(messages.es.insumos.unavailable)
  })

  it('falls back on the status for codes it does not know', () => {
    const t = messages.en.tasks.concept.errors
    expect(taskConceptErrorText(problem(403, 'FORBIDDEN'), messages.en, pesos)).toBe(t.forbidden)
    expect(taskConceptErrorText(problem(404, 'NOT_FOUND'), messages.en, pesos)).toBe(t.notFound)
    expect(taskConceptErrorText(problem(409, 'DATA_CONFLICT'), messages.en, pesos)).toBe(t.conflict)
    expect(taskConceptErrorText(problem(400, 'VALIDATION_FAILED'), messages.en, pesos)).toBe(t.invalid)
    expect(taskConceptErrorText(problem(401), messages.en, pesos)).toBe(t.session)
    expect(taskConceptErrorText(new Error('offline'), messages.en, pesos)).toBe(t.failed)
  })
})

describe('task page errors', () => {
  it('a description PATCH refused on a linked task says why, and so does a task created inside one with a concept', () => {
    expect(taskSaveErrorText(problem(409, 'DESCRIPTION_FROM_CONCEPT'), messages.en)).toBe(
      messages.en.tasks.concept.errors.descriptionFromConcept,
    )
    expect(taskSaveErrorText(problem(409, 'TASK_HAS_CONCEPT'), messages.es)).toBe(messages.es.tasks.concept.errors.taskHasConcept)
    expect(taskSaveErrorText(problem(403, 'FORBIDDEN'), messages.en)).toBe(messages.en.tasks.error.forbidden)
  })

  it('a refused typed budget says why', () => {
    const t = messages.en.tasks
    expect(budgetErrorText(problem(400, 'BUDGET_EXCEEDED'), messages.en)).toBe(t.budget.error.budgetExceeded)
    expect(budgetErrorText(problem(400, 'BUDGET_PARENT_MISSING'), messages.en)).toBe(t.budget.error.budgetParentMissing)
    expect(budgetErrorText(problem(409, 'BUDGET_FROM_CONCEPT'), messages.en)).toBe(t.concept.errors.budgetFromConcept)
    expect(budgetErrorText(problem(400, 'VALIDATION_FAILED'), messages.en)).toBe(t.budget.error.invalid)
    expect(budgetErrorText(problem(403, 'FORBIDDEN'), messages.en)).toBe(t.error.forbidden)
  })
})

describe('taskPriceRequest (conceptos.md §5 applied to PATCH T/concept)', () => {
  const analysis = { priceMode: 'ANALYSIS' as const, manualUnitPrice: null }

  it('only reveals the price field when manual is chosen and no price was ever stored', () => {
    expect(taskPriceRequest(analysis, { type: 'chooseManual' })).toBe('reveal')
  })

  it('switches to manual at once when a price is stored', () => {
    expect(taskPriceRequest({ priceMode: 'ANALYSIS', manualUnitPrice: 19 }, { type: 'chooseManual' })).toEqual({
      priceMode: 'MANUAL',
    })
  })

  it('saving a typed price sends it with the manual mode', () => {
    expect(taskPriceRequest(analysis, { type: 'save', manualPrice: 19 })).toEqual({
      priceMode: 'MANUAL',
      manualUnitPrice: 19,
    })
  })

  it('going back to the insumos keeps the stored price by not sending it', () => {
    expect(taskPriceRequest({ priceMode: 'MANUAL', manualUnitPrice: 19 }, { type: 'chooseAnalysis' })).toEqual({
      priceMode: 'ANALYSIS',
    })
  })

  it('choosing the mode already in use sends nothing', () => {
    expect(taskPriceRequest(analysis, { type: 'chooseAnalysis' })).toBeNull()
    expect(taskPriceRequest({ priceMode: 'MANUAL', manualUnitPrice: 5 }, { type: 'chooseManual' })).toBeNull()
  })
})

describe('concept draft (task page, contract §6.1)', () => {
  const priced = { codigo: '11403-C-56 S/L', descripcion: 'Muro de block', unidad: 'M2', price: 9, priceSource: 'ANALYSIS' as const }
  const unpriced = { ...priced, codigo: 'K3', price: null, priceSource: 'NONE' as const }
  const dollars = { toMxn: (amount: number) => Math.round(amount * 2000) / 100, fromMxn: (mxn: number) => mxn / 20 }
  const catalog = { ...emptyConceptDraft, descriptionSource: 'catalog' as const, picked: priced, quantity: '120.5' }
  const block = draftLineOf({ codigo: 'PZA-07', descripcion: 'BLOCK 15X20X40', unidad: 'PZA', costo: 85 }, 4, 'l-1')
  const scaffold = handDraftLine(handLineBody({ description: ' Renta de andamio ', unit: ' DIA ', quantity: '2', unitCost: '450' }), 'l-2')
  const insumos = { ...emptyConceptDraft, budgetSource: 'insumos' as const, lines: [block, scaffold] }
  const en = messages.en
  const v = en.tasks.concept.validation

  it('starts with a written description and no budget', () => {
    expect(emptyConceptDraft).toMatchObject({ descriptionSource: 'write', picked: null, budgetSource: 'none', typedBudget: '', lines: [] })
    expect(conceptDraftErrors(emptyConceptDraft, en)).toEqual({})
    expect(conceptDraftBody(emptyConceptDraft)).toBeNull()
  })

  it('the catalog source sends the code and quantity, and the typed unit price when given', () => {
    expect(conceptDraftBody(catalog)).toEqual({ conceptoCodigo: '11403-C-56 S/L', quantity: 120.5 })
    expect(conceptDraftBody({ ...catalog, price: '12' })).toEqual({ conceptoCodigo: '11403-C-56 S/L', quantity: 120.5, manualUnitPrice: 12 })
  })

  it('the catalog source wins over any budget choice left from before', () => {
    expect(conceptDraftBody({ ...catalog, budgetSource: 'typed', typedBudget: '50', lines: [block] })).toEqual({
      conceptoCodigo: '11403-C-56 S/L',
      quantity: 120.5,
    })
  })

  it('the catalog source needs a picked concept, a quantity above 0, and a price when the company has none', () => {
    expect(conceptDraftErrors({ ...catalog, picked: null, quantity: '0' }, en)).toEqual({ picked: v.pickConcept, quantity: v.quantity })
    expect(conceptDraftErrors({ ...catalog, picked: unpriced }, en)).toEqual({ price: v.priceRequired })
    expect(conceptDraftBody({ ...catalog, picked: unpriced, quantity: '3', price: '30' })).toEqual({
      conceptoCodigo: 'K3',
      quantity: 3,
      manualUnitPrice: 30,
    })
  })

  it('converts a unit price typed in dollars to pesos', () => {
    expect(conceptDraftBody({ ...catalog, quantity: '2', price: '1.50' }, dollars)).toEqual({
      conceptoCodigo: priced.codigo,
      quantity: 2,
      manualUnitPrice: 30,
    })
  })

  it('"From insumos" sends only the lines, with no description, unit or quantity', () => {
    expect(conceptDraftBody(insumos)).toEqual({
      conceptoCodigo: null,
      lines: [
        { insumoCodigo: 'PZA-07', quantity: 4 },
        { insumoCodigo: null, description: 'Renta de andamio', unit: 'DIA', quantity: 2, unitCost: 450 },
      ],
    })
  })

  it('"From insumos" needs at least one line', () => {
    expect(conceptDraftErrors({ ...insumos, lines: [] }, en)).toEqual({ lines: en.tasks.form.insumosRequired })
    expect(conceptDraftErrors(insumos, en)).toEqual({})
  })

  it('"Typed by hand" and "No budget" send no concept', () => {
    expect(conceptDraftBody({ ...emptyConceptDraft, budgetSource: 'typed', typedBudget: '500' })).toBeNull()
    expect(conceptDraftBody({ ...insumos, budgetSource: 'none' })).toBeNull()
  })

  it('"Typed by hand" needs a budget amount of 0 or more with cents', () => {
    const typed = { ...emptyConceptDraft, budgetSource: 'typed' as const }
    const b = en.sites.budget.validation
    expect(conceptDraftErrors(typed, en)).toEqual({ typedBudget: b.required })
    expect(conceptDraftErrors({ ...typed, typedBudget: '1.234' }, en)).toEqual({ typedBudget: b.decimals })
    expect(conceptDraftErrors({ ...typed, typedBudget: '0' }, en)).toEqual({})
  })

  it('previews the catalog planned cost from the company price or the typed price', () => {
    expect(draftPlannedCost({ ...catalog, quantity: '100' })).toBe(900)
    expect(draftPlannedCost({ ...catalog, quantity: '100', price: '12' })).toBe(1200)
    expect(draftPlannedCost({ ...catalog, picked: unpriced })).toBeNull()
    expect(draftPlannedCost({ ...catalog, quantity: '' })).toBeNull()
  })

  it('previews the §4 worked example: two lines of 0.333 × 1.00 at quantity 10 give 6.60', () => {
    const company = { ...priced, price: lineAmount(0.333, 1) + lineAmount(0.333, 1) }
    expect(draftPlannedCost({ ...catalog, picked: company, quantity: '10' })).toBe(6.6)
  })

  it('previews insumos as the sum of the rounded line amounts: 4 × 85.00 = 340.00', () => {
    expect(draftPlannedCost({ ...insumos, lines: [block] })).toBe(340)
    expect(draftPlannedCost(insumos)).toBe(1240)
    const third = { insumoCodigo: null, description: 'x', unit: 'KG', quantity: 0.333, unitCost: 1 }
    const thirds = [1, 2].map((n) => handDraftLine(third, `t-${n}`))
    expect(draftPlannedCost({ ...insumos, lines: thirds })).toBe(0.66)
  })

  it('previews a typed budget as the typed amount, in pesos', () => {
    expect(draftPlannedCost({ ...emptyConceptDraft, budgetSource: 'typed', typedBudget: '25' }, dollars)).toBe(500)
    expect(draftPlannedCost({ ...emptyConceptDraft, budgetSource: 'typed', typedBudget: 'x' })).toBeNull()
    expect(draftPlannedCost(emptyConceptDraft)).toBeNull()
  })

  it('a hand line keeps its trimmed text and the cost in pesos; a catalog line copies the insumo', () => {
    expect(scaffold).toEqual({ id: 'l-2', insumoCodigo: null, description: 'Renta de andamio', unit: 'DIA', quantity: 2, unitCost: 450 })
    expect(handDraftLine(handLineBody({ description: 'x', unit: 'DIA', quantity: '1', unitCost: '1.50' }, dollars), 'l-3').unitCost).toBe(30)
    expect(block).toEqual({ id: 'l-1', insumoCodigo: 'PZA-07', description: 'BLOCK 15X20X40', unit: 'PZA', quantity: 4, unitCost: 85 })
    expect(draftLineOf({ codigo: 'X', descripcion: 'Sin costo', unidad: 'PZA', costo: null }, 1, 'l-4').unitCost).toBe(0)
  })

  it('an edit starts from the task: its budget typed by hand, or no budget', () => {
    expect(initialConceptDraft({ allocatedBudget: 1500 })).toMatchObject({ budgetSource: 'typed', typedBudget: '1500.00' })
    expect(initialConceptDraft({ allocatedBudget: null })).toMatchObject({ budgetSource: 'none', typedBudget: '' })
    expect(initialConceptDraft(undefined)).toEqual(emptyConceptDraft)
    expect(initialConceptDraft({ allocatedBudget: 100 }, dollars).typedBudget).toBe('5.00')
  })

  it('what is available counts what the task already holds, since the planned cost replaces it', () => {
    expect(availableForTask({ unallocated: 500 })).toBe(500)
    expect(availableForTask({ unallocated: 500 }, { allocatedBudget: 120.25 })).toBe(620.25)
    expect(availableForTask({ unallocated: null }, { allocatedBudget: 10 })).toBeNull()
  })

  it('the overrun is the planned cost above what is available', () => {
    expect(overrun(900, 500)).toBe(400)
    expect(overrun(500, 500)).toBeNull()
    expect(overrun(900, null)).toBeNull()
    expect(overrun(null, 500)).toBeNull()
  })
})

describe('isLump (contract §6.1)', () => {
  const base = { linked: false, quantity: 1 }

  it('is true only for an unlinked view with quantity 1', () => {
    expect(isLump(base)).toBe(true)
    expect(isLump({ ...base, linked: true })).toBe(false)
    expect(isLump({ ...base, quantity: 300 })).toBe(false)
    expect(isLump({ ...base, quantity: null })).toBe(false)
  })
})

describe('insumo lines', () => {
  const v = messages.en.tasks.concept.validation
  const copied = {
    id: 'l-1',
    insumoCodigo: 'CAL-01',
    source: 'CATALOG' as const,
    description: 'CAL HIDRATADA',
    unit: 'KG',
    quantity: 0.05,
    unitCost: 4.85,
    amount: 0.24,
  }

  it('a hand line needs description, unit, a quantity above 0 and a unit cost of 0 or more', () => {
    expect(lineDraftErrors({ description: '', unit: ' ', quantity: '0', unitCost: '' }, v)).toEqual({
      description: v.descriptionRequired,
      unit: v.unitRequired,
      quantity: v.quantity,
      unitCost: v.priceRequired,
    })
    expect(lineDraftErrors({ description: 'Nivel láser', unit: 'DIA', quantity: '0.01', unitCost: '0' }, v)).toEqual({})
  })

  it('a hand line body has no insumo code and the cost in pesos', () => {
    expect(handLineBody({ description: ' Renta de nivel láser ', unit: 'DIA', quantity: '0.01', unitCost: '450' })).toEqual({
      insumoCodigo: null,
      description: 'Renta de nivel láser',
      unit: 'DIA',
      quantity: 0.01,
      unitCost: 450,
    })
  })

  it('a line edit starts from the stored values', () => {
    expect(lineDraftOf(copied)).toEqual({ description: 'CAL HIDRATADA', unit: 'KG', quantity: '0.05', unitCost: '4.85' })
  })

  it('a line edit sends only what changed', () => {
    const draft = lineDraftOf(copied)
    expect(lineEditPatch(copied, draft)).toEqual({})
    expect(lineEditPatch(copied, { ...draft, unitCost: '5.10', description: 'CAL' })).toEqual({ unitCost: 5.1, description: 'CAL' })
    expect(lineEditPatch(copied, { ...draft, quantity: '0.06' })).toEqual({ quantity: 0.06 })
  })

  it('an untouched cost shown in dollars is not resent after the round trip', () => {
    const dollars = { toMxn: (amount: number) => Math.round(amount * 1735) / 100, fromMxn: (mxn: number) => Math.round((mxn / 17.35) * 100) / 100 }
    const draft = lineDraftOf(copied, dollars)
    expect(lineEditPatch(copied, draft, dollars)).toEqual({})
  })
})

describe('after a concept write', () => {
  const view = {
    activityId: 't-1',
    catalogConceptCode: '10301-001',
    linked: true,
    description: 'Trazo',
    unit: 'M2',
    quantity: 120.5,
    priceMode: 'ANALYSIS' as const,
    manualUnitPrice: null,
    linesCost: 4.74,
    unitPrice: 4.74,
    plannedCost: 571.17,
    lines: [],
    skippedInsumoCodes: [],
    execution: null,
    awaitingPrice: false,
    createdAt: '2026-12-14T16:02:11Z',
    updatedAt: '2026-12-14T16:05:40Z',
  }

  it('the task takes the planned cost as its budget and the summary', () => {
    const updated = taskWithConcept({ ...task, allocatedBudget: 100 }, view)
    expect(updated.hasConcept).toBe(true)
    expect(updated.allocatedBudget).toBe(571.17)
    expect(updated.concept).toEqual({
      catalogConceptCode: '10301-001',
      description: 'Trazo',
      unit: 'M2',
      quantity: 120.5,
      priceMode: 'ANALYSIS',
      unitPrice: 4.74,
      plannedCost: 571.17,
      lineCount: 0,
      awaitingPrice: false,
    })
  })

  it('removing the concept keeps the budget', () => {
    const linked = taskWithConcept({ ...task, allocatedBudget: 100 }, view)
    const removed = taskWithoutConcept(linked)
    expect(removed).toMatchObject({ hasConcept: false, concept: null, allocatedBudget: 571.17 })
  })

  it('a linked write also copies the concept description into the task (T10); an unlinked one leaves it', () => {
    expect(taskWithConcept({ ...task, description: 'old' }, view).description).toBe('Trazo')
    const lump = { ...view, catalogConceptCode: null, linked: false, description: 'Muro' }
    expect(taskWithConcept({ ...task, description: 'mine' }, lump).description).toBe('mine')
  })

  it('says which insumos were skipped, in the singular for one and the plural otherwise', () => {
    expect(skippedText([], messages.en)).toBeNull()
    expect(skippedText(['I2'], messages.en)).toBe('1 insumo skipped: it is no longer in the catalog and was not copied (I2).')
    expect(skippedText(['I2', 'I7'], messages.en)).toBe(
      '2 insumos skipped: they are no longer in the catalog and were not copied (I2, I7).',
    )
    expect(skippedText(['I2'], messages.es)).toBe('1 insumo omitido: ya no está en el catálogo y no se copió (I2).')
    expect(skippedText(['I2', 'I7'], messages.es)).toBe(
      '2 insumos omitidos: ya no están en el catálogo y no se copiaron (I2, I7).',
    )
  })
})

describe('section display rule (contract §6.1, §7 item 39)', () => {
  const base = {
    activityId: 't-1',
    catalogConceptCode: null,
    linked: false,
    description: 'Limpieza final',
    unit: 'M2',
    quantity: 300,
    priceMode: 'MANUAL' as const,
    manualUnitPrice: 12.5,
    linesCost: 0,
    unitPrice: 12.5,
    plannedCost: 3750,
    lines: [],
    skippedInsumoCodes: [],
    execution: { planned: 3750, spent: 0, remaining: 3750, budgetExecution: 0 },
    createdAt: '2026-12-14T16:02:11Z',
    updatedAt: '2026-12-14T16:05:40Z',
  }
  const hidden = { ...base, quantity: null, plannedCost: null, execution: null }
  const reader = { view: true, seePlanned: false, edit: false }
  const budgetReader = { view: true, seePlanned: true, edit: false }
  const writer = { view: true, seePlanned: true, edit: true }

  const all = { unitPrice: true, linesCost: true, lineQuantity: true, lineAmount: true }

  it('without seePlanned there is no quantity, no quantity field, no planned cost and no comparison', () => {
    expect(conceptDisplay(hidden, reader)).toEqual({ quantity: false, editQuantity: false, plannedCost: false, execution: false, ...all })
  })

  it('never shows a figure the caller may not see, even if the server sent one', () => {
    expect(conceptDisplay(base, reader)).toMatchObject({ quantity: false, editQuantity: false, plannedCost: false, execution: false })
  })

  it('with seePlanned it shows the quantity, the planned cost and the comparison, read-only', () => {
    expect(conceptDisplay(base, budgetReader)).toEqual({ quantity: true, editQuantity: false, plannedCost: true, execution: true, ...all })
  })

  it('a writer also gets the quantity field', () => {
    expect(conceptDisplay(base, writer)).toEqual({ quantity: true, editQuantity: true, plannedCost: true, execution: true, ...all })
  })

  it('an unlinked view without VIEW_BUDGET draws no figure the server sent as null (T12)', () => {
    const line = { id: 'l-1', insumoCodigo: null, source: 'HAND' as const, description: 'Andamio', unit: 'DIA', quantity: null, unitCost: 450, amount: null }
    const unlinkedHidden = { ...hidden, manualUnitPrice: null, linesCost: null, unitPrice: null, lines: [line] }
    expect(conceptDisplay(unlinkedHidden, reader)).toEqual({
      quantity: false,
      editQuantity: false,
      plannedCost: false,
      execution: false,
      unitPrice: false,
      linesCost: false,
      lineQuantity: false,
      lineAmount: false,
    })
  })

  it('the view and summary schemas accept quantity, plannedCost and execution null', () => {
    expect(taskConceptViewSchema.safeParse(hidden).success).toBe(true)
    const summary = { catalogConceptCode: null, description: 'x', unit: 'M2', quantity: null, priceMode: 'ANALYSIS', unitPrice: null, plannedCost: null, lineCount: 0 }
    expect(taskConceptSummarySchema.safeParse(summary).success).toBe(true)
  })
})
