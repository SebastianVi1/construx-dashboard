import { describe, expect, it } from 'bun:test'
import type { Goal } from '../../../features/goals/goalsApi'
import type { Task } from '../../../features/tasks/tasksApi'
import { buildRows, mayDragBars, rowDelay } from '../../../features/gantt/ganttRows'

function goal(id: string, startAt: string, dueAt: string): Goal {
  return { id, projectId: 'p-1', name: `Phase ${id}`, startAt, dueAt, activityCount: 0, doneCount: 0, completed: false, allocatedBudget: null, allocatedToActivities: null, unallocated: null, spent: null, remaining: null }
}

function task(id: string, goalId: string, startAt: string, dueAt: string, status: Task['status'] = 'TODO'): Task {
  return {
    id,
    goalId,
    projectId: 'p-1',
    name: `Task ${id}`,
    startAt,
    dueAt,
    status,
    completedAt: null,
    assignees: [{ accessId: 'a-1', membershipId: 'm-1', fullName: 'Ana', avatarUrl: null, taskRole: 'LEAD' }],
    allocatedBudget: null,
    spent: null,
    parentId: null,
    position: 0,
    hasChildren: false,
    hasConcept: false,
    concept: null,
    conceptAwaitingPrice: false,
  }
}

const both = { canDrag: true, canManageGoal: true, canManageTask: true }

describe('buildRows', () => {
  it('orders phases by start then due, each followed by its tasks in tree order (position, then due date)', () => {
    const goals = [
      goal('late', '2027-02-01T00:00:00Z', '2027-03-01T00:00:00Z'),
      goal('long', '2027-01-01T00:00:00Z', '2027-04-01T00:00:00Z'),
      goal('short', '2027-01-01T00:00:00Z', '2027-01-20T00:00:00Z'),
    ]
    const tasks = {
      short: [
        task('s2', 'short', '2027-01-10T00:00:00Z', '2027-01-12T00:00:00Z'),
        task('s1', 'short', '2027-01-02T00:00:00Z', '2027-01-15T00:00:00Z'),
      ],
      late: [task('l1', 'late', '2027-02-02T00:00:00Z', '2027-02-03T00:00:00Z')],
    }
    expect(buildRows(goals, tasks, both).map((row) => row.id)).toEqual(['short', 's2', 's1', 'long', 'late', 'l1'])
  })

  it('carries kind, label, dates, status and the phase of each task', () => {
    const phase = goal('g', '2027-01-01T00:00:00Z', '2027-01-20T00:00:00Z')
    const done = task('t', 'g', '2027-01-02T00:00:00Z', '2027-01-03T00:00:00Z', 'DONE')
    const [phaseRow, taskRow] = buildRows([phase], { g: [done] }, both)

    expect(phaseRow).toEqual({
      kind: 'phase',
      id: 'g',
      label: 'Phase g',
      startAt: phase.startAt,
      dueAt: phase.dueAt,
      goal: phase,
      tasks: [done],
      canDrag: true,
    })
    expect(taskRow).toEqual({
      kind: 'task',
      id: 't',
      label: 'Task t',
      startAt: done.startAt,
      dueAt: done.dueAt,
      status: 'DONE',
      goal: phase,
      task: done,
      depth: 0,
      hasChildren: false,
      canDrag: true,
    })
  })

  it('lets only managers drag: phases with MANAGE_GOAL, tasks with MANAGE_ACTIVITY', () => {
    const phase = goal('g', '2027-01-01T00:00:00Z', '2027-01-20T00:00:00Z')
    const tasks = { g: [task('t', 'g', '2027-01-02T00:00:00Z', '2027-01-03T00:00:00Z')] }

    expect(buildRows([phase], tasks, { canDrag: true, canManageGoal: false, canManageTask: true }).map((row) => row.canDrag)).toEqual([
      false,
      true,
    ])
    expect(buildRows([phase], tasks, { canDrag: true, canManageGoal: true, canManageTask: false }).map((row) => row.canDrag)).toEqual([
      true,
      false,
    ])
  })

  it('lets no one drag without the drag right, whatever they manage', () => {
    const phase = goal('g', '2027-01-01T00:00:00Z', '2027-01-20T00:00:00Z')
    const tasks = { g: [task('t', 'g', '2027-01-02T00:00:00Z', '2027-01-03T00:00:00Z')] }
    expect(buildRows([phase], tasks, { ...both, canDrag: false }).map((row) => row.canDrag)).toEqual([false, false])
  })

  it('shows a phase whose tasks are not loaded or not visible with no task rows', () => {
    const phase = goal('g', '2027-01-01T00:00:00Z', '2027-01-20T00:00:00Z')
    const rows = buildRows([phase], {}, both)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ kind: 'phase', tasks: [] })
  })
})

describe('mayDragBars', () => {
  it('allows only the Owner and the Administrator', () => {
    expect(['OWNER', 'ADMINISTRATOR', 'RESIDENT', 'SITE_MANAGER', undefined].map(mayDragBars)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ])
  })
})

describe('rowDelay', () => {
  const day = (n: number) => new Date(2027, 0, n).toISOString()
  const today = new Date(2027, 0, 20)
  const open = task('open', 'g', day(1), day(10))
  const done = { ...task('done', 'g', day(1), day(10), 'DONE'), completedAt: day(13) }

  it('counts an open row up to today and a finished one up to its completion', () => {
    const [phase, first, second] = buildRows([goal('g', day(1), day(12))], { g: [open, done] }, both)
    expect(rowDelay(phase, phase.dueAt, today)).toBe(8)
    expect(rowDelay(first, day(10), today)).toBe(3)
    expect(rowDelay(second, day(10), today)).toBe(10)
  })

  it('ends a completed phase with its last completed task, and shows nothing without one', () => {
    const completed = { ...goal('g', day(1), day(12)), completed: true }
    const [withTasks] = buildRows([completed], { g: [done] }, both)
    const [without] = buildRows([completed], {}, both)
    expect(rowDelay(withTasks, day(12), today)).toBe(1)
    expect(rowDelay(without, day(12), today)).toBe(0)
  })
})
