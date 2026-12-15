import { PESOS, type MoneyConversion } from '../../currency'
import { markGuideStep } from '../guide'
import { budgetAmount, budgetChanged } from '../sites/budgetRules'
import { createTaskConcept, type NewTaskConcept } from './taskConceptApi'
import { conceptDraftBody, taskWithConcept, type ConceptDraft } from './taskConceptRules'
import type { TaskChanges } from './taskForm'
import { createTask, setTaskBudget, setTaskTeam, updateTask, type PhaseRef, type Task, type TaskInput } from './tasksApi'
import { taskSaveAssigns } from './teamRules'

/**
 * Create a task in a phase. One that was created with somebody on it ticks
 * the guide's "Assign a task" step; a task with nobody on it or a failed
 * create doesn't.
 */
export async function addTask(at: PhaseRef, input: TaskInput, create: typeof createTask = createTask): Promise<Task> {
  const created = await create(at, input)
  if (taskSaveAssigns(created)) markGuideStep('assign-task', at.organizationId)
  return created
}

type EditTaskOptions = {
  update?: typeof updateTask
  setTeam?: typeof setTaskTeam
  /** The rename went through but the team change after it failed: the task as the server now has it. */
  onPartial?: (task: Task) => void
}

/**
 * Edit a task: changed name, dates, color or description go to PATCH, then a
 * changed team to PUT `.../assignees`. Returns the server's last answer, or
 * the task itself when nothing changed and no request went out. A save that
 * leaves somebody on the task ticks the guide's "Assign a task" step; a
 * failed save or one that sent nothing doesn't.
 */
export async function editTask(
  at: PhaseRef,
  task: Task,
  changes: TaskChanges,
  { update = updateTask, setTeam = setTaskTeam, onPartial }: EditTaskOptions = {},
): Promise<Task> {
  // The server's answer to this save; stays null when no request went out.
  let answered: Task | null = null
  try {
    if (Object.keys(changes.patch).length > 0) answered = await update(at, task.id, changes.patch)
    if (changes.team) answered = await setTeam(at, task.id, changes.team)
  } catch (error) {
    if (answered) onPartial?.(answered)
    throw error
  }
  if (taskSaveAssigns(answered)) markGuideStep('assign-task', at.organizationId)
  return answered ?? task
}

/** What the Budget section sends after the task itself is saved: nothing, `PUT T/budget`, or `POST T/concept`. */
export type BudgetStep =
  | { kind: 'none' }
  | { kind: 'budget'; amount: number | null }
  | { kind: 'concept'; body: NewTaskConcept }

/**
 * The Budget step of a valid draft (contract §6.2). A Catalog concept or insumos create the Task concept. A typed
 * budget is put on create, and on edit only when it differs from `task.allocatedBudget` (compared in the typed
 * currency). "No budget" sends nothing on create, and on edit clears a stored budget with null. `task` is null on
 * create.
 */
export function budgetStep(
  draft: ConceptDraft,
  task: { allocatedBudget: number | null } | null,
  money: MoneyConversion = PESOS,
): BudgetStep {
  const body = conceptDraftBody(draft, money)
  if (body) return { kind: 'concept', body }
  if (draft.descriptionSource === 'catalog' || draft.budgetSource === 'insumos') return { kind: 'none' }
  const stored = task?.allocatedBudget ?? null
  if (draft.budgetSource === 'typed') {
    if (task && !budgetChanged(stored, draft.typedBudget, money)) return { kind: 'none' }
    return { kind: 'budget', amount: budgetAmount(draft.typedBudget, money) }
  }
  return stored === null ? { kind: 'none' } : { kind: 'budget', amount: null }
}

/** The outcome of a save: the task as the server last answered and, when the Budget step failed, why. */
export type BudgetSaveResult =
  | { task: Task; failed: null }
  | { task: Task; failed: 'budget' | 'concept'; error: unknown }

type BudgetDeps = {
  setBudget?: typeof setTaskBudget
  createConcept?: typeof createTaskConcept
}

/**
 * Send the Budget step for a saved task. A failure is reported, not thrown: the task itself is already saved, so the
 * page keeps the draft and a second Save sends only this call.
 */
export async function saveBudgetStep(
  at: PhaseRef,
  task: Task,
  step: BudgetStep,
  { setBudget = setTaskBudget, createConcept = createTaskConcept }: BudgetDeps = {},
): Promise<BudgetSaveResult> {
  if (step.kind === 'none') return { task, failed: null }
  try {
    if (step.kind === 'budget') return { task: await setBudget(at, task.id, step.amount), failed: null }
    return { task: taskWithConcept(task, await createConcept(at, task.id, step.body)), failed: null }
  } catch (error) {
    return { task, failed: step.kind, error }
  }
}

/**
 * The create sequence (contract §6.2): `POST .../activities`, then exactly one of `POST T/concept`, `PUT T/budget` or
 * nothing. A failed task create is thrown (nothing exists yet); a failed second call is a partial create that carries
 * the created task.
 */
export async function addTaskWithBudget(
  at: PhaseRef,
  input: TaskInput,
  step: BudgetStep,
  { create = createTask, ...deps }: BudgetDeps & { create?: typeof createTask } = {},
): Promise<BudgetSaveResult> {
  const created = await addTask(at, input, create)
  return saveBudgetStep(at, created, step, deps)
}
