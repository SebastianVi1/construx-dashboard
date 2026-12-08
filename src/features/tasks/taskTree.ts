import type { Task } from './tasksApi'

/** The names of the levels under a phase (ADR 0012), by how deep a task sits. */
export const taskLevels = ['subpartida', 'concepto'] as const

export type TaskLevel = (typeof taskLevels)[number]

/** A task directly under its partida is a Subpartida; every task inside a subpartida, at any depth, is a Concepto. */
export function levelOf(depth: number): TaskLevel {
  return depth === 0 ? 'subpartida' : 'concepto'
}

/** Siblings in the order the tree shows them: the position chosen, then the due date, then the name. */
export function bySiblingOrder(a: Task, b: Task): number {
  return a.position - b.position || Date.parse(a.dueAt) - Date.parse(b.dueAt) || a.name.localeCompare(b.name)
}

export type TaskNode = { task: Task; depth: number; children: TaskNode[] }

/**
 * The tasks as a tree under their phase. A task whose parent is not in the list (it should always be, the server
 * sends the tasks above each match) is placed at the top, so nothing disappears.
 */
export function buildTaskTree(tasks: Task[]): TaskNode[] {
  const ids = new Set(tasks.map((task) => task.id))
  const byParent = new Map<string | null, Task[]>()
  for (const task of tasks) {
    const parent = task.parentId !== null && ids.has(task.parentId) ? task.parentId : null
    byParent.set(parent, [...(byParent.get(parent) ?? []), task])
  }
  const build = (parent: string | null, depth: number): TaskNode[] =>
    (byParent.get(parent) ?? []).toSorted(bySiblingOrder).map((task) => ({
      task,
      depth,
      children: build(task.id, depth + 1),
    }))
  return build(null, 0)
}

/** The rows to show, in order: each node, followed by its children unless it is collapsed. */
export function visibleNodes(nodes: TaskNode[], collapsed: ReadonlySet<string>): TaskNode[] {
  return nodes.flatMap((node) => [
    node,
    ...(node.children.length > 0 && !collapsed.has(node.task.id) ? visibleNodes(node.children, collapsed) : []),
  ])
}

/** How many of the tasks at the bottom of a node are done. A task without children counts as one task. */
export function leafProgress(node: TaskNode): { done: number; total: number } {
  if (node.children.length === 0) return { done: node.task.status === 'DONE' ? 1 : 0, total: 1 }
  return node.children.reduce(
    (sum, child) => {
      const part = leafProgress(child)
      return { done: sum.done + part.done, total: sum.total + part.total }
    },
    { done: 0, total: 0 },
  )
}

/** The ids of every task below {@code id}, however deep. */
export function descendantIds(tasks: Task[], id: string): Set<string> {
  const found = new Set<string>()
  const queue = [id]
  while (queue.length > 0) {
    const current = queue.shift()!
    for (const task of tasks) {
      if (task.parentId === current && !found.has(task.id)) {
        found.add(task.id)
        queue.push(task.id)
      }
    }
  }
  return found
}

/** Where a task can be moved to: any other task of the phase, except itself and what sits below it. */
export function moveTargets(tasks: Task[], task: Task): Task[] {
  const below = descendantIds(tasks, task.id)
  return tasks.filter((other) => other.id !== task.id && !below.has(other.id)).toSorted(bySiblingOrder)
}

/** The tasks sharing a task's parent, in display order. */
export function siblingsOf(tasks: Task[], task: Task): Task[] {
  return tasks.filter((other) => other.parentId === task.parentId).toSorted(bySiblingOrder)
}

/** The position a task takes after one step among its siblings, or null when it is already at that end. */
export function stepPosition(tasks: Task[], task: Task, step: -1 | 1): number | null {
  const siblings = siblingsOf(tasks, task)
  const index = siblings.findIndex((other) => other.id === task.id)
  const target = index + step
  if (index < 0 || target < 0 || target >= siblings.length) return null
  return target
}

