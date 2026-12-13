import { filterCounts } from '../../components/filter'
import { canPerform, type MyAccess } from '../permissions/can'
import { taskStatuses, type Task, type TaskStatus } from './tasksApi'
import { isOnTeam } from './teamRules'

export type TaskActions = {
  start: boolean
  complete: boolean
  /** Take a done task back to in progress, with a reason. */
  reopen: boolean
  /** Write a Progress note; same reach as start and complete, whatever the status. */
  note: boolean
  edit: boolean
  reassign: boolean
  remove: boolean
  /** Create a task inside this one. */
  addInside: boolean
  /** Reorder it among its siblings or move it under another task. */
  move: boolean
}

/**
 * Which task actions the UI offers. Start and complete pass `OWN` scope for
 * any team member (compared by membership id), and only for the moves the status
 * allows (a done task can be reopened, with a reason; Progress notes: any status); edit and delete need `MANAGE_ACTIVITY` beyond `OWN`, reassign needs
 * `ASSIGN_ACTIVITY`. A task with child tasks is started and completed by them, so neither is offered there
 * (ADR 0012). `onSite` is the caller's own access to the task's site when known. The server still checks every request.
 */
export function taskActions(access: MyAccess | null, task: Task, context: { onSite?: boolean }): TaskActions {
  const own = isOnTeam(task, access?.membershipId ?? null)
  const move = canPerform(access, 'MANAGE_ACTIVITY', task.projectId, { onSite: context.onSite, own })
  const manage = canPerform(access, 'MANAGE_ACTIVITY', task.projectId, { onSite: context.onSite })
  const leaf = task.hasChildren !== true
  return {
    start: move && leaf && task.status === 'TODO',
    complete: move && leaf && task.status !== 'DONE',
    reopen: move && leaf && task.status === 'DONE',
    note: move,
    edit: manage,
    reassign: canPerform(access, 'ASSIGN_ACTIVITY', task.projectId, { onSite: context.onSite }),
    remove: manage,
    addInside: manage && canPerform(access, 'ASSIGN_ACTIVITY', task.projectId, { onSite: context.onSite }),
    move: manage,
  }
}

export type StatusGroup = { status: TaskStatus; tasks: Task[] }

/** To do, in progress, done (all three, even when empty), each ordered by due date. */
export function groupByStatus(tasks: Task[]): StatusGroup[] {
  const byDue = tasks.toSorted((a, b) => Date.parse(a.dueAt) - Date.parse(b.dueAt))
  return taskStatuses.map((status) => ({ status, tasks: byDue.filter((task) => task.status === status) }))
}

/** Tasks for the chosen status (`''` keeps all) and how many each filter tab would show. */
export function filterByStatus(tasks: Task[], status: TaskStatus | '') {
  return filterCounts(tasks, (task) => task.status, taskStatuses, status)
}

/** The task details page; the API path needs the site and phase too. */
export function taskDetailPath(task: Pick<Task, 'projectId' | 'goalId' | 'id'>): string {
  const part = encodeURIComponent
  return `/sites/${part(task.projectId)}/phases/${part(task.goalId)}/tasks/${part(task.id)}`
}
