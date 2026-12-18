import { describe, expect, it } from 'bun:test'
import {
  buildTaskTree,
  descendantIds,
  leafProgress,
  levelOf,
  moveTargets,
  stepPosition,
  visibleNodes,
} from '../../../features/tasks/taskTree'
import type { Task } from '../../../features/tasks/tasksApi'

function task(id: string, over: Partial<Task> = {}): Task {
  return {
    id,
    goalId: 'g-1',
    projectId: 'p-1',
    name: id,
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
    ...over,
  }
}

describe('levelOf', () => {
  it('names the top level subpartida and everything inside it concepto', () => {
    expect(levelOf(0)).toBe('subpartida')
    expect(levelOf(1)).toBe('concepto')
    expect(levelOf(2)).toBe('concepto')
    expect(levelOf(7)).toBe('concepto')
  })
})

describe('buildTaskTree', () => {
  it('nests children under their parent, ordered by position then due date', () => {
    const tasks = [
      task('wall', { parentId: 'frame', position: 1 }),
      task('frame'),
      task('beam', { parentId: 'frame', position: 0 }),
      task('rebar', { parentId: 'beam' }),
    ]
    const tree = buildTaskTree(tasks)

    expect(tree.map((node) => node.task.id)).toEqual(['frame'])
    expect(tree[0].children.map((node) => node.task.id)).toEqual(['beam', 'wall'])
    expect(tree[0].children[0].children[0]).toMatchObject({ depth: 2 })
    expect(tree[0].children[0].children[0].task.id).toBe('rebar')
  })

  it('keeps a task whose parent is missing at the top instead of dropping it', () => {
    const tree = buildTaskTree([task('orphan', { parentId: 'gone' })])
    expect(tree.map((node) => node.task.id)).toEqual(['orphan'])
  })
})

describe('visibleNodes', () => {
  it('hides the children of collapsed tasks only', () => {
    const tree = buildTaskTree([task('frame'), task('beam', { parentId: 'frame' }), task('loose')])

    expect(visibleNodes(tree, new Set()).map((n) => n.task.id)).toEqual(['frame', 'beam', 'loose'])
    expect(visibleNodes(tree, new Set(['frame'])).map((n) => n.task.id)).toEqual(['frame', 'loose'])
  })
})

describe('leafProgress', () => {
  it('counts the tasks at the bottom of a node, not the nodes above them', () => {
    const tasks = [
      task('frame', { status: 'IN_PROGRESS' }),
      task('beam', { parentId: 'frame', status: 'DONE' }),
      task('rebar', { parentId: 'frame', status: 'TODO' }),
    ]
    const [frame] = buildTaskTree(tasks)
    expect(leafProgress(frame)).toEqual({ done: 1, total: 2 })
  })

  it('counts a task without children as one task', () => {
    const [only] = buildTaskTree([task('loose', { status: 'DONE' })])
    expect(leafProgress(only)).toEqual({ done: 1, total: 1 })
  })
})

describe('descendantIds and moveTargets', () => {
  const tasks = [
    task('frame'),
    task('beam', { parentId: 'frame' }),
    task('rebar', { parentId: 'beam' }),
    task('loose'),
  ]

  it('collects every task below, however deep', () => {
    expect([...descendantIds(tasks, 'frame')].sort()).toEqual(['beam', 'rebar'])
  })

  it('offers any task but itself and what sits below it', () => {
    const targets = moveTargets(tasks, tasks[0]).map((t) => t.id)
    expect(targets).toEqual(['loose'])
    expect(moveTargets(tasks, tasks[1]).map((t) => t.id).sort()).toEqual(['frame', 'loose'])
  })
})

describe('stepPosition', () => {
  const tasks = [task('a', { position: 0 }), task('b', { position: 1 }), task('c', { position: 2 })]

  it('moves one step among the siblings and stops at either end', () => {
    expect(stepPosition(tasks, tasks[1], -1)).toBe(0)
    expect(stepPosition(tasks, tasks[1], 1)).toBe(2)
    expect(stepPosition(tasks, tasks[0], -1)).toBeNull()
    expect(stepPosition(tasks, tasks[2], 1)).toBeNull()
  })
})

