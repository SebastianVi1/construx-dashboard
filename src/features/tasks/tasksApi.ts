import { z } from 'zod'
import { ApiError, deleteJson, getJson, sendJson } from '../../lib/http'
import { goalPath } from '../goals/goalsApi'
import { personSchema } from '../people/personSchema'
import { organizationPath } from '../../lib/apiPaths'
import { taskConceptSummarySchema } from './taskConceptApi'

export const taskStatuses = ['TODO', 'IN_PROGRESS', 'DONE'] as const

export type TaskStatus = (typeof taskStatuses)[number]

/** Positions in a task's team, most senior first; a task has exactly one LEAD. */
export const taskRoles = ['LEAD', 'FOREMAN', 'CREW'] as const

export type TaskRole = (typeof taskRoles)[number]

/** One requested place in a team: who, and in which task role. */
export type TeamPlace = { accessId: string; taskRole: TaskRole }

export const assigneeSchema = personSchema.extend({
  accessId: z.string().min(1),
  membershipId: z.string().min(1),
  taskRole: z.enum(taskRoles),
})

export type Assignee = z.infer<typeof assigneeSchema>

/**
 * `ActivityResponse`: a task of a phase. A task with child tasks takes its dates, budget and status from them
 * and may have no team; a task without children always has one (ADR 0012).
 */
export const taskSchema = z.object({
  id: z.string().min(1),
  goalId: z.string().min(1),
  goalName: z.string().nullish(),
  projectId: z.string().min(1),
  projectName: z.string().nullish(),
  name: z.string(),
  description: z.string().nullish(),
  startAt: z.string(),
  dueAt: z.string(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullish(),
  status: z.enum(taskStatuses),
  completedAt: z.string().nullable(),
  assignees: z.array(assigneeSchema),
  /** Share of the phase budget; null when unset or without VIEW_BUDGET. */
  allocatedBudget: z.number().nullable().default(null),
  /** Charged to this task and, with child tasks, to everything under it; null without VIEW_BUDGET. */
  spent: z.number().nullable().default(null),
  /** The task this one sits under; null directly under the phase. */
  parentId: z.string().nullable().default(null),
  /** Order among siblings, from 0. */
  position: z.number().int().nonnegative().default(0),
  /** True when the task has child tasks: its dates, budget and status come from them. */
  hasChildren: z.boolean().default(false),
  /** Whether the task has a Task concept, for every caller; its budget then comes from the concept. */
  hasConcept: z.boolean().default(false),
  /** The Task concept summary; null without one or without VIEW_PRICES. */
  concept: taskConceptSummarySchema.nullable().default(null),
  /** For every caller: the task's Task concept is in analysis mode with no lines, so it has no price yet. */
  conceptAwaitingPrice: z.boolean().default(false),
})

export type Task = z.infer<typeof taskSchema>

/** Where a phase's tasks live. */
export type PhaseRef = { organizationId: string; siteId: string; goalId: string }

export type TaskFilter = { status?: TaskStatus; assigneeAccessId?: string }

export type TaskInput = {
  color?: string
  description?: string
  name: string
  startAt: string
  dueAt: string
  assignees: TeamPlace[]
  /** The task to create this one inside; absent creates it directly under the phase. */
  parentId?: string
}

function tasksPath(at: PhaseRef): string {
  return `${goalPath(at.organizationId, at.siteId, at.goalId)}/activities`
}

function taskPath(at: PhaseRef, taskId: string): string {
  return `${tasksPath(at)}/${encodeURIComponent(taskId)}`
}

function query(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) if (value) search.set(name, value)
  const text = search.toString()
  return text ? `?${text}` : ''
}

/**
 * Tasks of a phase, the whole tree in one list: each task's `parentId` and `position` place it. A status or assignee
 * filter also returns the tasks above each match, so a match keeps its place in the tree.
 */
export function listTasks(at: PhaseRef, filter: TaskFilter = {}): Promise<Task[]> {
  return getJson(`${tasksPath(at)}${query(filter)}`, z.array(taskSchema))
}

export function createTask(at: PhaseRef, input: TaskInput): Promise<Task> {
  const body = {
    name: input.name.trim(),
    startAt: input.startAt,
    dueAt: input.dueAt,
    assignees: input.assignees,
    ...(input.color !== undefined ? { color: input.color } : {}),
    ...(input.description !== undefined ? { description: input.description } : {}),
    ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
  }
  return sendJson('post', tasksPath(at), body, 201, taskSchema)
}

export function getTask(at: PhaseRef, taskId: string): Promise<Task> {
  return getJson(taskPath(at, taskId), taskSchema)
}

/** Rename and/or reschedule; both dates are checked as a pair. A task with child tasks has no dates of its own to change. */
export function updateTask(
  at: PhaseRef,
  taskId: string,
  patch: Partial<Pick<TaskInput, 'name' | 'startAt' | 'dueAt'>> & { color?: string; description?: string },
): Promise<Task> {
  return sendJson('patch', taskPath(at, taskId), patch, 200, taskSchema)
}

/** Owner and Finance only: carves the task budget out of its phase budget; null clears it. A task with child tasks has none of its own. */
export function setTaskBudget(at: PhaseRef, taskId: string, amount: number | null): Promise<Task> {
  return sendJson('put', `${taskPath(at, taskId)}/budget`, { allocatedBudget: amount }, 200, taskSchema)
}

/**
 * Replaces the whole team. A task without children needs exactly one LEAD; a task with children may have no team,
 * and when it has people, exactly one LEAD. Requires `ASSIGN_ACTIVITY`.
 */
export function setTaskTeam(at: PhaseRef, taskId: string, assignees: TeamPlace[]): Promise<Task> {
  return sendJson('put', `${taskPath(at, taskId)}/assignees`, { assignees }, 200, taskSchema)
}

/**
 * Moves a task under another task of the same phase, or directly under the phase when `parentId` is null, at
 * `position` among its new siblings (last when null). Requires `MANAGE_ACTIVITY`.
 */
export function moveTask(
  at: PhaseRef,
  taskId: string,
  target: { parentId: string | null; position?: number | null },
): Promise<Task> {
  return sendJson(
    'post',
    `${taskPath(at, taskId)}/move`,
    { parentId: target.parentId, position: target.position ?? null },
    200,
    taskSchema,
  )
}

/** TODO → IN_PROGRESS. */
export function startTask(at: PhaseRef, taskId: string): Promise<Task> {
  return sendJson('post', `${taskPath(at, taskId)}/start`, undefined, 200, taskSchema)
}

/** TODO or IN_PROGRESS → DONE. A done task cannot be reopened in v1. */
export function completeTask(at: PhaseRef, taskId: string): Promise<Task> {
  return sendJson('post', `${taskPath(at, taskId)}/complete`, undefined, 200, taskSchema)
}

export function deleteTask(at: PhaseRef, taskId: string): Promise<void> {
  return deleteJson(taskPath(at, taskId))
}

/** Tasks whose team includes the caller, on every site of the organization, ordered by due date. Leaf tasks only. */
export function listMyTasks(organizationId: string, status?: TaskStatus): Promise<Task[]> {
  return getJson(`${organizationPath(organizationId)}/activities/mine${query({ status })}`, z.array(taskSchema))
}

/** Where a task lives, from the ids it carries. */
export function phaseOf(organizationId: string, task: Pick<Task, 'projectId' | 'goalId'>): PhaseRef {
  return { organizationId, siteId: task.projectId, goalId: task.goalId }
}

export type TaskErrorKind =
  | 'afterPhase'
  | 'invalid'
  | 'transition'
  | 'session'
  | 'forbidden'
  | 'notFound'
  | 'generic'

/**
 * Message for a failed task request. A 400 `INVALID_ARGUMENT` means the due
 * date is after the phase's; 404 is a missing task, phase or team member on
 * the site; 409 is a move the task's status or tree does not allow, or deleting
 * a task that has expenses or notes.
 */
export function taskErrorKind(error: unknown): TaskErrorKind {
  if (!(error instanceof ApiError)) return 'generic'
  if (error.status === 400) return error.code === 'INVALID_ARGUMENT' ? 'afterPhase' : 'invalid'
  if (error.status === 409) return 'transition'
  if (error.status === 401) return 'session'
  if (error.status === 403) return 'forbidden'
  if (error.status === 404) return 'notFound'
  return 'generic'
}
