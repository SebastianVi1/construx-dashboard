import { daysLate } from '../goals/dueAt'
import type { Goal } from '../goals/goalsApi'
import { buildTaskTree, visibleNodes } from '../tasks/taskTree'
import type { Task, TaskStatus } from '../tasks/tasksApi'

export type PhaseRow = {
  kind: 'phase'
  id: string
  label: string
  startAt: string
  dueAt: string
  goal: Goal
  /** The phase's visible tasks, every level, which its edges cannot cut through. */
  tasks: Task[]
  canDrag: boolean
}

export type TaskRow = {
  kind: 'task'
  id: string
  label: string
  startAt: string
  dueAt: string
  status: TaskStatus
  goal: Goal
  task: Task
  /** How far the task sits under its phase; 0 directly under it. */
  depth: number
  /** A task with child tasks shows the span of its children and cannot be dragged (ADR 0012). */
  hasChildren: boolean
  canDrag: boolean
}

export type GanttRow = PhaseRow | TaskRow

/** `canDrag`: the viewer may change dates by dragging; the manage flags still apply on top. */
export type RowPermissions = { canDrag: boolean; canManageGoal: boolean; canManageTask: boolean }

/** Only these roles reschedule from the chart; the edit dialogs follow permissions as usual. */
export function mayDragBars(roleCode: string | undefined): boolean {
  return roleCode === 'OWNER' || roleCode === 'ADMINISTRATOR'
}

/**
 * Days a row ran past `dueAt`: up to the day it was completed, or up to today while open. A completed phase ends with
 * its last completed task; with no completion date known, it shows no delay.
 */
export function rowDelay(row: GanttRow, dueAt: string, today: Date): number {
  const done = row.kind === 'task' ? row.status === 'DONE' : row.goal.completed
  if (!done) return daysLate(dueAt, today)
  const completed = (row.kind === 'task' ? [row.task] : row.tasks).flatMap((task) =>
    task.completedAt ? [Date.parse(task.completedAt)] : [],
  )
  return completed.length === 0 ? 0 : daysLate(dueAt, new Date(Math.max(...completed)))
}

const byDates = (a: { startAt: string; dueAt: string }, b: { startAt: string; dueAt: string }) =>
  Date.parse(a.startAt) - Date.parse(b.startAt) || Date.parse(a.dueAt) - Date.parse(b.dueAt)

/** Chart rows: each phase in start order, followed by its tasks in tree order (each task, then the tasks inside it). */
export function buildRows(goals: Goal[], tasksByGoal: Record<string, Task[] | undefined>, can: RowPermissions): GanttRow[] {
  return goals.toSorted(byDates).flatMap((goal) => {
    const tasks = tasksByGoal[goal.id] ?? []
    const phase: PhaseRow = {
      kind: 'phase',
      id: goal.id,
      label: goal.name,
      startAt: goal.startAt,
      dueAt: goal.dueAt,
      goal,
      tasks,
      canDrag: can.canDrag && can.canManageGoal,
    }
    const nodes = visibleNodes(buildTaskTree(tasks), new Set())
    return [
      phase,
      ...nodes.map(
        ({ task, depth, children }): TaskRow => ({
          kind: 'task',
          id: task.id,
          label: task.name,
          startAt: task.startAt,
          dueAt: task.dueAt,
          status: task.status,
          goal,
          task,
          depth,
          hasChildren: children.length > 0,
          canDrag: can.canDrag && can.canManageTask && children.length === 0,
        }),
      ),
    ]
  })
}
