import { describe, expect, it } from 'bun:test'
import { findTaskOption, taskOptionGroups, withCurrentTask } from '../../../features/floor-plans/taskOptions'
import type { PinTask } from '../../../features/floor-plans/pinsApi'
import type { Goal } from '../../../features/goals/goalsApi'
import type { Task } from '../../../features/tasks/tasksApi'

const goal = (id: string, name: string) => ({ id, name }) as Goal
const task = (id: string, goalId: string, patch: Partial<Task> = {}) =>
  ({ id, goalId, name: `Task ${id}`, status: 'TODO', hasChildren: false, ...patch }) as Task

const phases = [goal('g1', 'Foundations'), goal('g2', 'Frame'), goal('g3', 'Roof')]
const tasks = {
  g1: [task('t1', 'g1'), task('t2', 'g1', { status: 'DONE' }), task('t3', 'g1', { hasChildren: true })],
  g2: [task('t4', 'g2', { status: 'IN_PROGRESS' })],
  g3: [task('t5', 'g3', { status: 'DONE' })],
}

describe('taskOptionGroups', () => {
  it('offers unfinished leaf tasks, grouped by phase in phase order, and leaves out empty phases', () => {
    expect(taskOptionGroups(phases, tasks)).toEqual([
      {
        goalId: 'g1',
        goalName: 'Foundations',
        options: [{ id: 't1', name: 'Task t1', description: null, goalId: 'g1' }],
      },
      { goalId: 'g2', goalName: 'Frame', options: [{ id: 't4', name: 'Task t4', description: null, goalId: 'g2' }] },
    ])
  })

  it('carries each task its details, which fill in the pin', () => {
    const [group] = taskOptionGroups([goal('g1', 'Foundations')], {
      g1: [task('t9', 'g1', { description: 'Grade C30' })],
    })
    expect(group.options[0].description).toBe('Grade C30')
  })

  it('is empty before the tasks load', () => {
    expect(taskOptionGroups(phases, {})).toEqual([])
  })
})

describe('findTaskOption', () => {
  it('finds an offered task in any phase, and not a finished one', () => {
    const groups = taskOptionGroups(phases, tasks)
    expect(findTaskOption(groups, 't4')?.goalId).toBe('g2')
    expect(findTaskOption(groups, 't2')).toBeUndefined()
  })
})

describe('withCurrentTask', () => {
  it('keeps the linked task listed even once it is finished', () => {
    const current = { id: 't2', goalId: 'g1', goalName: 'Foundations', name: 'Task t2', status: 'DONE' } as PinTask
    expect(withCurrentTask(taskOptionGroups(phases, tasks), current)[0].options.map((o) => o.id)).toEqual(['t1', 't2'])
  })

  it('adds the phase of the linked task when it has no open task left', () => {
    const current = { id: 't5', goalId: 'g3', goalName: 'Roof', name: 'Task t5', status: 'DONE' } as PinTask
    expect(withCurrentTask(taskOptionGroups(phases, tasks), current).at(-1)).toEqual({
      goalId: 'g3',
      goalName: 'Roof',
      options: [{ id: 't5', name: 'Task t5', description: null, goalId: 'g3' }],
    })
  })

  it('changes nothing without a current task, or when it is already offered', () => {
    const groups = taskOptionGroups(phases, tasks)
    expect(withCurrentTask(groups, null)).toEqual(groups)
    const offered = { id: 't1', goalId: 'g1', goalName: 'Foundations', name: 'Task t1', status: 'TODO' } as PinTask
    expect(withCurrentTask(groups, offered)).toEqual(groups)
  })
})
