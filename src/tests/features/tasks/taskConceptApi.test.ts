import { afterEach, describe, expect, it, mock } from 'bun:test'
import type { AxiosInstance } from 'axios'
import { ApiError, configureHttp } from '../../../lib/http'
import {
  addTaskConceptLine,
  createTaskConcept,
  getTaskConcept,
  linkTaskConcept,
  refreshTaskConcept,
  removeTaskConcept,
  removeTaskConceptLine,
  taskConceptSummarySchema,
  taskConceptViewSchema,
  unlinkTaskConcept,
  updateTaskConcept,
  updateTaskConceptLine,
} from '../../../features/tasks/taskConceptApi'
import { taskSchema } from '../../../features/tasks/tasksApi'

const csrfOk = { data: { headerName: 'X-XSRF-TOKEN', token: 'proof' } }
const at = { organizationId: 'org-1', siteId: 'p-1', goalId: 'g-1' }
const T = '/api/organizations/org-1/projects/p-1/goals/g-1/activities/t-1'
const awkward = '11403-C-56 S/L'

/** The view of contract §2.3, for a caller with VIEW_BUDGET. */
const view = {
  activityId: 't-1',
  catalogConceptCode: '10301-001',
  linked: true,
  description: 'Trazo y nivelación manual',
  unit: 'M2',
  quantity: 120.5,
  priceMode: 'ANALYSIS',
  manualUnitPrice: null,
  linesCost: 4.74,
  unitPrice: 4.74,
  plannedCost: 571.17,
  lines: [
    { id: 'l-1', insumoCodigo: 'CAL-01', source: 'CATALOG', description: 'CAL HIDRATADA', unit: 'KG', quantity: 0.05, unitCost: 4.85, amount: 0.24 },
    { id: 'l-2', insumoCodigo: null, source: 'HAND', description: 'Renta de nivel láser', unit: 'DIA', quantity: 0.01, unitCost: 450, amount: 4.5 },
  ],
  skippedInsumoCodes: [],
  execution: { planned: 571.17, spent: 300, remaining: 271.17, budgetExecution: 52.5 },
  createdAt: '2026-12-14T16:02:11Z',
  updatedAt: '2026-12-14T16:05:40Z',
}

/** The same view for VIEW_PRICES without VIEW_BUDGET: the keys stay, the totals and the quantity are null. */
const memberView = { ...view, quantity: null, plannedCost: null, execution: null }

/** A lump concept (2026-12-15, T11): unlinked, quantity 1, unit LOTE, priced by its lines. */
const lumpView = {
  ...view,
  catalogConceptCode: null,
  linked: false,
  description: 'Muro',
  unit: 'LOTE',
  quantity: 1,
  linesCost: 1240,
  unitPrice: 1240,
  plannedCost: 1240,
  lines: [
    { id: 'l-1', insumoCodigo: 'PZA-07', source: 'CATALOG', description: 'BLOCK 15X20X40', unit: 'PZA', quantity: 4, unitCost: 85, amount: 340 },
    { id: 'l-2', insumoCodigo: null, source: 'HAND', description: 'Renta de andamio', unit: 'DIA', quantity: 2, unitCost: 450, amount: 900 },
  ],
  execution: null,
}

/** The lump view for VIEW_PRICES without VIEW_BUDGET: an unlinked concept also hides its price figures (T12). */
const memberLumpView = {
  ...lumpView,
  quantity: null,
  plannedCost: null,
  manualUnitPrice: null,
  linesCost: null,
  unitPrice: null,
  lines: lumpView.lines.map((line) => ({ ...line, quantity: null, amount: null })),
}

type Call = { method: string; url: string; body: unknown }

function stubApi(answer: { status: number; data?: unknown }) {
  const calls: Call[] = []
  const get = mock(async (url: string) => {
    if (url.endsWith('/auth/csrf')) return csrfOk
    calls.push({ method: 'get', url, body: undefined })
    return answer
  })
  const send = (method: string) =>
    mock(async (url: string, ...rest: unknown[]) => {
      // axios: post/put/patch(url, body, config); delete(url, config) with the body in config.data.
      const body = method === 'delete' ? (rest[0] as { data?: unknown } | undefined)?.data : rest[0]
      calls.push({ method, url, body })
      return answer
    })
  const client = { get, post: send('post'), put: send('put'), patch: send('patch'), delete: send('delete') }
  configureHttp({ client: client as unknown as AxiosInstance, baseUrl: '/api' })
  return calls
}

describe('task concept API: paths and verbs (contract §3)', () => {
  afterEach(() => mock.restore())

  it('reads the concept of a task', async () => {
    const calls = stubApi({ status: 200, data: view })
    expect((await getTaskConcept(at, 't-1')).plannedCost).toBe(571.17)
    expect(calls).toEqual([{ method: 'get', url: `${T}/concept`, body: undefined }])
  })

  it('creates from the catalog with the code in the body only', async () => {
    const calls = stubApi({ status: 201, data: view })
    await createTaskConcept(at, 't-1', { conceptoCodigo: awkward, quantity: 120.5 })
    expect(calls).toEqual([{ method: 'post', url: `${T}/concept`, body: { conceptoCodigo: awkward, quantity: 120.5 } }])
  })

  it('creates by hand', async () => {
    const calls = stubApi({ status: 201, data: { ...view, catalogConceptCode: null, linked: false, lines: [] } })
    const body = { conceptoCodigo: null, description: 'Limpieza final', unit: 'M2', quantity: 300, manualUnitPrice: 12.5 }
    expect((await createTaskConcept(at, 't-1', body)).linked).toBe(false)
    expect(calls[0]).toEqual({ method: 'post', url: `${T}/concept`, body })
  })

  it('creates a lump concept from insumos with its lines in one request, as given', async () => {
    const calls = stubApi({ status: 201, data: lumpView })
    const body = {
      conceptoCodigo: null,
      lines: [
        { insumoCodigo: 'PZA-07', quantity: 4 },
        { insumoCodigo: null, description: 'Renta de andamio', unit: 'DIA', quantity: 2, unitCost: 450 },
      ],
    }
    expect((await createTaskConcept(at, 't-1', body)).plannedCost).toBe(1240)
    expect(calls).toEqual([{ method: 'post', url: `${T}/concept`, body }])
  })

  it('patches the header', async () => {
    const calls = stubApi({ status: 200, data: view })
    await updateTaskConcept(at, 't-1', { priceMode: 'MANUAL', manualUnitPrice: 19 })
    expect(calls[0]).toEqual({ method: 'patch', url: `${T}/concept`, body: { priceMode: 'MANUAL', manualUnitPrice: 19 } })
  })

  it('links or changes the catalog concept with PUT, the code in the body', async () => {
    const calls = stubApi({ status: 200, data: view })
    await linkTaskConcept(at, 't-1', awkward)
    expect(calls[0]).toEqual({ method: 'put', url: `${T}/concept/catalog-link`, body: { conceptoCodigo: awkward } })
  })

  it('unlinks with DELETE and reads the view it answers', async () => {
    const calls = stubApi({ status: 200, data: { ...view, catalogConceptCode: null, linked: false } })
    expect((await unlinkTaskConcept(at, 't-1')).linked).toBe(false)
    expect(calls[0]).toMatchObject({ method: 'delete', url: `${T}/concept/catalog-link` })
  })

  it('refreshes with a POST and no body', async () => {
    const calls = stubApi({ status: 200, data: { ...view, skippedInsumoCodes: ['I2'] } })
    expect((await refreshTaskConcept(at, 't-1')).skippedInsumoCodes).toEqual(['I2'])
    expect(calls[0]).toEqual({ method: 'post', url: `${T}/concept/refresh`, body: undefined })
  })

  it('removes the concept with DELETE and a 204', async () => {
    const calls = stubApi({ status: 204 })
    await removeTaskConcept(at, 't-1')
    expect(calls[0]).toMatchObject({ method: 'delete', url: `${T}/concept` })
  })

  it('adds a catalog line and a hand line', async () => {
    const calls = stubApi({ status: 201, data: view })
    await addTaskConceptLine(at, 't-1', { insumoCodigo: 'CEM 50/KG', quantity: 0.05 })
    await addTaskConceptLine(at, 't-1', { insumoCodigo: null, description: 'Renta', unit: 'DIA', quantity: 0.01, unitCost: 450 })
    expect(calls[0]).toEqual({ method: 'post', url: `${T}/concept/lines`, body: { insumoCodigo: 'CEM 50/KG', quantity: 0.05 } })
    expect(calls[1]?.body).toEqual({ insumoCodigo: null, description: 'Renta', unit: 'DIA', quantity: 0.01, unitCost: 450 })
  })

  it('edits and removes a line by its id', async () => {
    const calls = stubApi({ status: 200, data: view })
    await updateTaskConceptLine(at, 't-1', 'l-1', { unitCost: 5.1 })
    await removeTaskConceptLine(at, 't-1', 'l-1')
    expect(calls[0]).toEqual({ method: 'patch', url: `${T}/concept/lines/l-1`, body: { unitCost: 5.1 } })
    expect(calls[1]).toMatchObject({ method: 'delete', url: `${T}/concept/lines/l-1` })
  })

  it('never puts a code in a URL', async () => {
    const calls = stubApi({ status: 200, data: view })
    await linkTaskConcept(at, 't-1', awkward)
    await createTaskConcept(at, 't-1', { conceptoCodigo: awkward, quantity: 1 }).catch(() => undefined)
    await addTaskConceptLine(at, 't-1', { insumoCodigo: 'CEM 50/KG', quantity: 1 }).catch(() => undefined)
    expect(calls).toHaveLength(3)
    for (const call of calls) {
      expect(call.url).not.toContain('S/L')
      expect(call.url).not.toContain(encodeURIComponent(awkward))
    }
  })

  it('surfaces a problem as an ApiError with its code and properties', async () => {
    stubApi({ status: 400, data: { code: 'BUDGET_EXCEEDED', available: 500, shortfall: 400 } })
    const failure = await createTaskConcept(at, 't-1', { conceptoCodigo: 'K1', quantity: 100 }).catch((error: unknown) => error)
    expect(failure).toBeInstanceOf(ApiError)
    expect((failure as ApiError).code).toBe('BUDGET_EXCEEDED')
    expect((failure as ApiError).problemNumber('shortfall')).toBe(400)
  })

  it('rejects a malformed answer', async () => {
    stubApi({ status: 200, data: { ...view, plannedCost: '571.17' } })
    await expect(getTaskConcept(at, 't-1')).rejects.toBeInstanceOf(ApiError)
  })
})

describe('task concept schemas', () => {
  it('parse the view with nullable execution, manual price and catalog code', () => {
    const parsed = taskConceptViewSchema.parse({ ...view, catalogConceptCode: null, linked: false })
    expect(parsed.catalogConceptCode).toBeNull()
    expect(parsed.manualUnitPrice).toBeNull()
    expect(parsed.execution?.budgetExecution).toBe(52.5)
    expect(taskConceptViewSchema.parse({ ...view, execution: { ...view.execution, planned: 0, budgetExecution: null } }).execution?.budgetExecution).toBeNull()
  })

  it('parse the view without VIEW_BUDGET: quantity, plannedCost and execution null', () => {
    const parsed = taskConceptViewSchema.parse(memberView)
    expect(parsed.quantity).toBeNull()
    expect(parsed.plannedCost).toBeNull()
    expect(parsed.execution).toBeNull()
    expect(parsed.unitPrice).toBe(4.74)
    expect(parsed.lines[0]?.amount).toBe(0.24)
  })

  it('parse an unlinked view without VIEW_BUDGET: price figures and line quantity and amount null (T12)', () => {
    const parsed = taskConceptViewSchema.parse(memberLumpView)
    expect(parsed.linesCost).toBeNull()
    expect(parsed.unitPrice).toBeNull()
    expect(parsed.manualUnitPrice).toBeNull()
    expect(parsed.lines.map((line) => [line.quantity, line.unitCost, line.amount])).toEqual([
      [null, 85, null],
      [null, 450, null],
    ])
  })

  it('reject a view with a key missing, a bad mode or a bad line source', () => {
    const missing: Record<string, unknown> = { ...view }
    delete missing.execution
    expect(taskConceptViewSchema.safeParse(missing).success).toBe(false)
    expect(taskConceptViewSchema.safeParse({ ...view, priceMode: 'AUTO' }).success).toBe(false)
    expect(taskConceptViewSchema.safeParse({ ...view, lines: [{ ...view.lines[0], source: 'OTHER' }] }).success).toBe(false)
  })

  it('parse the task summary with and without the planned cost', () => {
    const summary = { catalogConceptCode: '10301-001', description: 'Trazo', unit: 'M2', quantity: 120.5, priceMode: 'ANALYSIS', unitPrice: 18.42, plannedCost: 2219.61, lineCount: 3 }
    expect(taskConceptSummarySchema.parse(summary).plannedCost).toBe(2219.61)
    expect(taskConceptSummarySchema.parse({ ...summary, quantity: null, plannedCost: null }).plannedCost).toBeNull()
    expect(taskConceptSummarySchema.safeParse({ ...summary, lineCount: -1 }).success).toBe(false)
  })

  it('parse the summary of an unlinked concept without VIEW_BUDGET: unitPrice null', () => {
    const summary = { catalogConceptCode: null, description: 'Muro', unit: 'LOTE', quantity: null, priceMode: 'ANALYSIS', unitPrice: null, plannedCost: null, lineCount: 2 }
    expect(taskConceptSummarySchema.parse(summary).unitPrice).toBeNull()
  })

  it('reject a line whose unit cost is missing, even when the figures are hidden', () => {
    const line = { ...memberLumpView.lines[0], unitCost: null }
    expect(taskConceptViewSchema.safeParse({ ...memberLumpView, lines: [line] }).success).toBe(false)
  })

  it('taskSchema defaults hasConcept to false and concept to null', () => {
    const parsed = taskSchema.parse({
      id: 't-1',
      goalId: 'g-1',
      projectId: 'p-1',
      name: 'Trazo',
      startAt: '2026-11-20T08:00:00Z',
      dueAt: '2026-12-01T18:00:00Z',
      status: 'TODO',
      completedAt: null,
      assignees: [],
    })
    expect(parsed.hasConcept).toBe(false)
    expect(parsed.concept).toBeNull()
  })

  it('taskSchema accepts a concept summary with unitPrice null', () => {
    const parsed = taskSchema.parse({
      id: 't-1',
      goalId: 'g-1',
      projectId: 'p-1',
      name: 'Muro',
      startAt: '2026-11-20T08:00:00Z',
      dueAt: '2026-12-01T18:00:00Z',
      status: 'TODO',
      completedAt: null,
      assignees: [],
      hasConcept: true,
      concept: { catalogConceptCode: null, description: 'Muro', unit: 'LOTE', quantity: null, priceMode: 'ANALYSIS', unitPrice: null, plannedCost: null, lineCount: 2 },
    })
    expect(parsed.concept?.unitPrice).toBeNull()
  })
})
