import { describe, expect, it } from 'bun:test'
import { emptyConceptDraft, type ConceptDraft } from '../../../features/tasks/taskConceptRules'
import type { NewTaskConcept, TaskConceptView } from '../../../features/tasks/taskConceptApi'
import { addTask, addTaskWithBudget, budgetStep, editTask, saveBudgetStep, type BudgetStep } from '../../../features/tasks/taskSave'
import type { PhaseRef, Task, TaskInput, TeamPlace } from '../../../features/tasks/tasksApi'
import { recordGuideMarks } from '../../support/guideMarks'

const marks = recordGuideMarks()
const at: PhaseRef = { organizationId: 'org-1', siteId: 'site-1', goalId: 'goal-1' }
const team: TeamPlace[] = [{ accessId: 'access-1', taskRole: 'LEAD' }]
const crew: Task['assignees'] = [{ accessId: 'access-1', membershipId: 'mem-1', fullName: 'Ana Ruiz', avatarUrl: null, taskRole: 'LEAD' }]
const taskWith = (assignees: Task['assignees']) => ({ id: 'task-1', name: 'Colar losa', assignees }) as Task

describe('addTask', () => {
  const input: TaskInput = { name: 'Colar losa', startAt: '2026-12-01T14:00:00Z', dueAt: '2026-12-02T23:00:00Z', assignees: team }

  it('creates the task and ticks "Assign a task" in its Company when it has a team', async () => {
    const sent: unknown[] = []
    const created = await addTask(at, input, async (...args) => {
      sent.push(args)
      return taskWith(crew)
    })
    expect(created).toEqual(taskWith(crew))
    expect(sent).toEqual([[at, input]])
    expect(marks).toEqual([{ stepId: 'assign-task', organizationId: 'org-1' }])
  })

  it('does not tick the step when the created task has nobody on it', async () => {
    await addTask(at, { ...input, assignees: [] }, async () => taskWith([]))
    expect(marks).toEqual([])
  })

  it('does not tick the step when the create fails, and passes the error on', async () => {
    const failure = new Error('400')
    await expect(
      addTask(at, input, async () => {
        throw failure
      }),
    ).rejects.toBe(failure)
    expect(marks).toEqual([])
  })
})

describe('editTask', () => {
  const task = taskWith([])
  const neverCalled = async (): Promise<Task> => {
    throw new Error('no request expected')
  }

  it('saves a new team and ticks "Assign a task" in its Company', async () => {
    const sent: unknown[] = []
    const saved = await editTask(at, task, { patch: {}, team }, {
      update: neverCalled,
      setTeam: async (...args) => {
        sent.push(args)
        return taskWith(crew)
      },
    })
    expect(saved).toEqual(taskWith(crew))
    expect(sent).toEqual([[at, 'task-1', team]])
    expect(marks).toEqual([{ stepId: 'assign-task', organizationId: 'org-1' }])
  })

  it('renames first, then saves the team, and returns the last answer', async () => {
    const calls: string[] = []
    const renamed = { ...taskWith([]), name: 'Colar losa N2' }
    const saved = await editTask(at, task, { patch: { name: 'Colar losa N2' }, team }, {
      update: async () => {
        calls.push('update')
        return renamed
      },
      setTeam: async () => {
        calls.push('setTeam')
        return { ...renamed, assignees: crew }
      },
    })
    expect(calls).toEqual(['update', 'setTeam'])
    expect(saved).toEqual({ ...renamed, assignees: crew })
  })

  it('ticks the step when a rename of a task that has a team goes through', async () => {
    const assigned = taskWith(crew)
    await editTask(at, assigned, { patch: { name: 'Colar losa N2' }, team: null }, {
      update: async () => ({ ...assigned, name: 'Colar losa N2' }),
      setTeam: neverCalled,
    })
    expect(marks).toEqual([{ stepId: 'assign-task', organizationId: 'org-1' }])
  })

  it('sends nothing, ticks nothing and returns the task when nothing changed', async () => {
    const assigned = taskWith(crew)
    const saved = await editTask(at, assigned, { patch: {}, team: null }, { update: neverCalled, setTeam: neverCalled })
    expect(saved).toBe(assigned)
    expect(marks).toEqual([])
  })

  it('reports a rename that went through when the team change after it fails, then passes the error on', async () => {
    const renamed = { ...taskWith([]), name: 'Colar losa N2' }
    const partial: Task[] = []
    const failure = new Error('400')
    await expect(
      editTask(at, task, { patch: { name: 'Colar losa N2' }, team }, {
        update: async () => renamed,
        setTeam: async () => {
          throw failure
        },
        onPartial: (saved) => partial.push(saved),
      }),
    ).rejects.toBe(failure)
    expect(partial).toEqual([renamed])
    expect(marks).toEqual([])
  })

  it('reports nothing when the first request fails', async () => {
    const partial: Task[] = []
    const failure = new Error('400')
    await expect(
      editTask(at, task, { patch: { name: 'Colar losa N2' }, team }, {
        update: async () => {
          throw failure
        },
        setTeam: neverCalled,
        onPartial: (saved) => partial.push(saved),
      }),
    ).rejects.toBe(failure)
    expect(partial).toEqual([])
    expect(marks).toEqual([])
  })
})

const dollars = { toMxn: (amount: number) => Math.round(amount * 2000) / 100, fromMxn: (mxn: number) => mxn / 20 }
const picked = { codigo: 'K1', descripcion: 'TRAZO Y NIVELACION', unidad: 'M2', price: 9, priceSource: 'ANALYSIS' as const }
const lines = [{ id: 'l-1', insumoCodigo: 'PZA-07', description: 'BLOCK', unit: 'PZA', quantity: 4, unitCost: 85 }]
const draft = (patch: Partial<ConceptDraft>): ConceptDraft => ({ ...emptyConceptDraft, ...patch })

describe('budgetStep: what the Budget section sends after the task', () => {
  it('the catalog source creates the concept', () => {
    expect(budgetStep(draft({ descriptionSource: 'catalog', picked, quantity: '100' }), null)).toEqual({
      kind: 'concept',
      body: { conceptoCodigo: 'K1', quantity: 100 },
    })
  })

  it('"From insumos" creates the lump concept with its lines', () => {
    expect(budgetStep(draft({ budgetSource: 'insumos', lines }), null)).toEqual({
      kind: 'concept',
      body: { conceptoCodigo: null, lines: [{ insumoCodigo: 'PZA-07', quantity: 4 }] },
    })
  })

  it('on create, "Typed by hand" puts the amount in pesos and "No budget" sends nothing', () => {
    expect(budgetStep(draft({ budgetSource: 'typed', typedBudget: '1500' }), null)).toEqual({ kind: 'budget', amount: 1500 })
    expect(budgetStep(draft({ budgetSource: 'typed', typedBudget: '25' }), null, dollars)).toEqual({ kind: 'budget', amount: 500 })
    expect(budgetStep(draft({}), null)).toEqual({ kind: 'none' })
  })

  it('on edit, puts the typed amount only when it changed', () => {
    const task = { allocatedBudget: 1500 }
    expect(budgetStep(draft({ budgetSource: 'typed', typedBudget: '1500.00' }), task)).toEqual({ kind: 'none' })
    expect(budgetStep(draft({ budgetSource: 'typed', typedBudget: '1600' }), task)).toEqual({ kind: 'budget', amount: 1600 })
    expect(budgetStep(draft({ budgetSource: 'typed', typedBudget: '75.00' }), task, dollars)).toEqual({ kind: 'none' })
    expect(budgetStep(draft({ budgetSource: 'typed', typedBudget: '10' }), { allocatedBudget: null })).toEqual({ kind: 'budget', amount: 10 })
  })

  it('on edit, "No budget" clears a stored budget with null, and sends nothing when there is none', () => {
    expect(budgetStep(draft({}), { allocatedBudget: 1500 })).toEqual({ kind: 'budget', amount: null })
    expect(budgetStep(draft({}), { allocatedBudget: null })).toEqual({ kind: 'none' })
  })
})

const conceptView = {
  activityId: 'task-1',
  catalogConceptCode: 'K1',
  linked: true,
  description: 'TRAZO Y NIVELACION',
  unit: 'M2',
  quantity: 100,
  priceMode: 'ANALYSIS',
  manualUnitPrice: null,
  linesCost: 9,
  unitPrice: 9,
  plannedCost: 900,
  lines: [],
  skippedInsumoCodes: [],
  execution: null,
  awaitingPrice: false,
  createdAt: '2026-12-15T10:00:00Z',
  updatedAt: '2026-12-15T10:00:00Z',
} satisfies TaskConceptView

describe('addTaskWithBudget: the create sequence (contract §6.2)', () => {
  const input: TaskInput = { name: 'Colar losa', startAt: '2026-12-01T14:00:00Z', dueAt: '2026-12-02T23:00:00Z', assignees: team }
  const created = { ...taskWith(crew), allocatedBudget: null, hasConcept: false, concept: null, description: null } as Task

  function recorder(fail?: 'budget' | 'concept') {
    const calls: string[] = []
    const failure = new Error('400')
    const deps = {
      create: async (...args: unknown[]) => {
        calls.push(`create ${JSON.stringify(args[1])}`)
        return created
      },
      setBudget: async (_at: PhaseRef, id: string, amount: number | null) => {
        calls.push(`budget ${id} ${amount}`)
        if (fail === 'budget') throw failure
        return { ...created, allocatedBudget: amount }
      },
      createConcept: async (_at: PhaseRef, id: string, body: NewTaskConcept) => {
        calls.push(`concept ${id} ${JSON.stringify(body)}`)
        if (fail === 'concept') throw failure
        return conceptView
      },
    }
    return { calls, deps, failure }
  }

  const steps: Array<[string, BudgetStep, string[]]> = [
    ['nothing more for "No budget"', { kind: 'none' }, []],
    ['PUT budget for "Typed by hand"', { kind: 'budget', amount: 1500 }, ['budget task-1 1500']],
    ['POST concept for a concept', { kind: 'concept', body: { conceptoCodigo: 'K1', quantity: 100 } }, ['concept task-1 {"conceptoCodigo":"K1","quantity":100}']],
  ]

  for (const [name, step, after] of steps) {
    it(`creates the task first, then ${name}`, async () => {
      const { calls, deps } = recorder()
      const result = await addTaskWithBudget(at, input, step, deps)
      expect(calls).toEqual([`create ${JSON.stringify(input)}`, ...after])
      expect(result.failed).toBeNull()
    })
  }

  it('returns the task as the concept leaves it: its budget and the copied description', async () => {
    const { deps } = recorder()
    const result = await addTaskWithBudget(at, input, { kind: 'concept', body: { conceptoCodigo: 'K1', quantity: 100 } }, deps)
    expect(result.task).toMatchObject({ id: 'task-1', hasConcept: true, allocatedBudget: 900, description: 'TRAZO Y NIVELACION' })
  })

  it('reports a failed concept as a partial create carrying the created task', async () => {
    const { deps, failure } = recorder('concept')
    const result = await addTaskWithBudget(at, input, { kind: 'concept', body: { conceptoCodigo: null, lines: [] } }, deps)
    expect(result).toEqual({ task: created, failed: 'concept', error: failure })
  })

  it('reports a failed budget as a partial create carrying the created task', async () => {
    const { deps, failure } = recorder('budget')
    const result = await addTaskWithBudget(at, input, { kind: 'budget', amount: 1500 }, deps)
    expect(result).toEqual({ task: created, failed: 'budget', error: failure })
  })

  it('passes a failed task create on, with nothing else sent', async () => {
    const failure = new Error('409')
    const calls: string[] = []
    const deps = {
      create: async () => {
        throw failure
      },
      setBudget: async () => {
        calls.push('budget')
        return created
      },
      createConcept: async () => {
        calls.push('concept')
        return conceptView
      },
    }
    await expect(addTaskWithBudget(at, input, { kind: 'budget', amount: 1 }, deps)).rejects.toBe(failure)
    expect(calls).toEqual([])
  })
})

describe('saveBudgetStep: the second call alone, as an edit or a retry sends it', () => {
  const task = { ...taskWith(crew), allocatedBudget: 1500, hasConcept: false, concept: null } as Task

  it('sends nothing and keeps the task when there is nothing to send', async () => {
    const result = await saveBudgetStep(at, task, { kind: 'none' }, {
      setBudget: async () => {
        throw new Error('no request expected')
      },
      createConcept: async () => {
        throw new Error('no request expected')
      },
    })
    expect(result).toEqual({ task, failed: null })
  })

  it('clears the budget with null', async () => {
    const sent: unknown[] = []
    const result = await saveBudgetStep(at, task, { kind: 'budget', amount: null }, {
      setBudget: async (...args) => {
        sent.push(args)
        return { ...task, allocatedBudget: null }
      },
      createConcept: async () => conceptView,
    })
    expect(sent).toEqual([[at, 'task-1', null]])
    expect(result.task.allocatedBudget).toBeNull()
  })
})
