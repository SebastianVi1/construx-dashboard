import { describe, expect, it } from 'bun:test'
import { messages } from '../../../i18n/messages'
import { taskConceptSummarySchema, taskConceptViewSchema } from '../../../features/tasks/taskConceptApi'
import { taskWithConcept, taskWithoutConcept } from '../../../features/tasks/taskConceptRules'
import { savedTaskOf, savedTaskText } from '../../../features/tasks/taskFormRoute'
import { taskSchema } from '../../../features/tasks/tasksApi'

const task = {
  id: 't-1',
  goalId: 'g-1',
  projectId: 'p-1',
  name: 'Muro',
  startAt: '2026-12-01T00:00:00Z',
  dueAt: '2026-12-31T00:00:00Z',
  status: 'TODO',
  completedAt: null,
  assignees: [],
}

const view = {
  activityId: 't-1',
  catalogConceptCode: 'EXT-001',
  linked: true,
  description: 'Muro de block',
  unit: 'M2',
  quantity: 1,
  priceMode: 'ANALYSIS',
  manualUnitPrice: null,
  linesCost: 0,
  unitPrice: 0,
  plannedCost: 0,
  lines: [],
  skippedInsumoCodes: [],
  execution: null,
  createdAt: '2026-12-17T10:00:00Z',
  updatedAt: '2026-12-17T10:00:00Z',
}

const summary = {
  catalogConceptCode: 'EXT-001',
  description: 'Muro de block',
  unit: 'M2',
  quantity: 1,
  priceMode: 'ANALYSIS',
  unitPrice: 0,
  plannedCost: 0,
  lineCount: 0,
}

describe('awaiting a price (company-concepts.md §5.6)', () => {
  it('defaults conceptAwaitingPrice and awaitingPrice to false when absent', () => {
    expect(taskSchema.parse(task).conceptAwaitingPrice).toBe(false)
    expect(taskConceptViewSchema.parse(view).awaitingPrice).toBe(false)
    expect(taskConceptSummarySchema.parse(summary).awaitingPrice).toBe(false)
  })

  it('reads them when the server sends them', () => {
    expect(taskSchema.parse({ ...task, hasConcept: true, conceptAwaitingPrice: true }).conceptAwaitingPrice).toBe(true)
    expect(taskConceptViewSchema.parse({ ...view, awaitingPrice: true }).awaitingPrice).toBe(true)
    expect(taskConceptSummarySchema.parse({ ...summary, awaitingPrice: true }).awaitingPrice).toBe(true)
  })

  it('follows a concept write: priced clears the flag, removed clears it too', () => {
    const awaiting = taskSchema.parse({ ...task, hasConcept: true, conceptAwaitingPrice: true })
    const priced = taskConceptViewSchema.parse({ ...view, priceMode: 'MANUAL', manualUnitPrice: 10, awaitingPrice: false })
    expect(taskWithConcept(awaiting, priced).conceptAwaitingPrice).toBe(false)
    expect(taskWithConcept(awaiting, priced).concept?.awaitingPrice).toBe(false)
    const still = taskConceptViewSchema.parse({ ...view, awaitingPrice: true })
    expect(taskWithConcept(awaiting, still).conceptAwaitingPrice).toBe(true)
    expect(taskWithoutConcept(awaiting).conceptAwaitingPrice).toBe(false)
  })
})

describe('the notice a selection leaves for the Partida page', () => {
  it('reads a saved selection from the navigation state', () => {
    const state = { savedTask: { name: '', created: true, selection: { taskCount: 5, subpartidaCount: 3 } } }
    expect(savedTaskOf(state)).toEqual({ name: '', created: true, selection: { taskCount: 5, subpartidaCount: 3 } })
  })

  it('ignores a malformed selection and keeps the task notice', () => {
    expect(savedTaskOf({ savedTask: { name: 'Muro', created: true, selection: { taskCount: '5' } } })).toEqual({
      name: 'Muro',
      created: true,
    })
  })

  it('words each notice in the current language', () => {
    expect(savedTaskText({ name: 'Muro', created: true }, messages.en)).toBe(
      messages.en.tasks.created.replace('{name}', 'Muro'),
    )
    expect(savedTaskText({ name: 'Muro', created: false }, messages.es)).toBe(messages.es.tasks.saved)
    expect(
      savedTaskText({ name: '', created: true, selection: { taskCount: 5, subpartidaCount: 3 } }, messages.es),
    ).toBe('Se agregaron 5 tareas en 3 subpartidas.')
  })
})
