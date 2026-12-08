import type { Goal } from '../goals/goalsApi'
import type { Task } from '../tasks/tasksApi'
import type { PinTask } from './pinsApi'

/** A task the picker offers. Its name and details fill in an issue linked to it. */
export type TaskOption = { id: string; name: string; description: string | null; goalId: string }

export type TaskOptionGroup = { goalId: string; goalName: string; options: TaskOption[] }

/**
 * The tasks an issue can be linked to: unfinished leaf tasks, grouped by phase in the phase order. A task with child
 * tasks only groups its children, and a finished task has nothing left to fix. Phases without such a task are left out.
 */
export function taskOptionGroups(goals: Goal[], tasksByGoal: Record<string, Task[]>): TaskOptionGroup[] {
  return goals
    .map((goal) => ({
      goalId: goal.id,
      goalName: goal.name,
      options: (tasksByGoal[goal.id] ?? [])
        .filter((task) => !task.hasChildren && task.status !== 'DONE')
        .map((task) => ({ id: task.id, name: task.name, description: task.description ?? null, goalId: goal.id })),
    }))
    .filter((group) => group.options.length > 0)
}

/** The offered task with this id, in any phase. */
export function findTaskOption(groups: TaskOptionGroup[], id: string): TaskOption | undefined {
  return groups.flatMap((group) => group.options).find((option) => option.id === id)
}

/**
 * Keeps the pin's current task listed, so an edit still shows what is linked even when that task has since been
 * finished or has children. Without it the select would silently show another task.
 */
export function withCurrentTask(groups: TaskOptionGroup[], current: PinTask | null): TaskOptionGroup[] {
  if (!current || groups.some((group) => group.options.some((option) => option.id === current.id))) return groups
  const option: TaskOption = {
    id: current.id,
    name: current.name,
    description: current.description ?? null,
    goalId: current.goalId,
  }
  if (!groups.some((group) => group.goalId === current.goalId)) {
    return [...groups, { goalId: current.goalId, goalName: current.goalName, options: [option] }]
  }
  return groups.map((group) =>
    group.goalId === current.goalId ? { ...group, options: [...group.options, option] } : group,
  )
}
