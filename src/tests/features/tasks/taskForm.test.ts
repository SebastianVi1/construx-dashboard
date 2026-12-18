import { describe, expect, it } from 'bun:test'
import { TEXT_LIMITS } from '../../../components/form'
import { instantToLocalInput } from '../../../features/goals/dueAt'
import { buildTaskChanges, makeTaskSchema } from '../../../features/tasks/taskForm'
import type { Task } from '../../../features/tasks/tasksApi'

const messages = {
  nameRequired: 'name',
  nameMax: 'max',
  descriptionMax: 'descMax',
  startRequired: 'start',
  dueRequired: 'due',
  startAfterDue: 'order',
  beforePhase: 'before',
  afterPhase: 'after',
  startPast: 'startPast',
  duePast: 'duePast',
}
const task: Task = {
  id: 't-1',
  goalId: 'g-1',
  projectId: 'p-1',
  name: 'Pour slab',
  startAt: '2026-11-20T08:00:00Z',
  dueAt: '2026-12-01T18:00:00Z',
  status: 'TODO',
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

type Values = { name: string; startAt: string; dueAt: string }

function issues(values: Values, phase?: { startAt: string; dueAt: string }) {
  return makeTaskSchema(messages, phase).safeParse(values).error?.issues.map((issue) => issue.message) ?? []
}

// Phase spanning Dec 1–15 (stored with time components to test day-level comparison)
const phase = { startAt: new Date(2026, 11, 1, 8, 0).toISOString(), dueAt: new Date(2026, 11, 15, 18, 0).toISOString() }
const valid = { name: 'Pour', startAt: '2026-12-02', dueAt: '2026-12-10' }
const sameTeam = [{ accessId: 'a-1', taskRole: 'LEAD' as const }]

describe('task form', () => {
  it('requires a name, a start and a due date', () => {
    expect(issues({ name: '', startAt: '', dueAt: '' })).toEqual(['name', 'start', 'due'])
    expect(issues(valid)).toEqual([])
  })

  it('rejects a start after the due', () => {
    expect(issues({ ...valid, startAt: '2026-12-11' }, phase)).toEqual(['order'])
    expect(issues({ ...valid, startAt: '2026-12-10' }, phase)).toEqual([])
  })

  it('rejects dates outside the phase using day-level comparison', () => {
    expect(issues({ ...valid, dueAt: '2026-12-16' }, phase)).toEqual(['after'])
    expect(issues({ ...valid, dueAt: '2026-12-15' }, phase)).toEqual([])
    expect(issues({ ...valid, startAt: '2026-11-30' }, phase)).toEqual(['before'])
    expect(issues({ ...valid, startAt: '2026-12-01' }, phase)).toEqual([])
  })

  it('accepts dates in the past, as long as they are inside the phase', () => {
    const phase = { startAt: '2026-06-01T00:00:00Z', dueAt: '2027-03-01T00:00:00Z' }
    const creating = makeTaskSchema(messages, phase, 'color')
    const issuesWith = (values: Values) =>
      creating.safeParse(values).error?.issues.map((issue) => issue.message) ?? []
    expect(issuesWith({ name: 'x', startAt: '2026-12-01', dueAt: '2026-12-15' })).toEqual([])
    expect(issuesWith({ name: 'x', startAt: '2026-07-10', dueAt: '2026-07-15' })).toEqual([])
    expect(issuesWith({ name: 'x', startAt: '2026-03-01', dueAt: '2026-03-15' })).not.toEqual([])
    expect(issuesWith({ name: 'x', startAt: '2027-02-01', dueAt: '2027-04-15' })).not.toEqual([])
  })

  it('splits an edit into the PATCH fields and a new team, sending only changes', () => {
    const unchanged = {
      name: 'Pour slab',
      startAt: instantToLocalInput(task.startAt),
      dueAt: instantToLocalInput(task.dueAt),
    }
    expect(buildTaskChanges(task, unchanged, sameTeam)).toEqual({ patch: {}, team: null })

    const team = [
      { accessId: 'a-2', taskRole: 'LEAD' as const },
      { accessId: 'a-1', taskRole: 'CREW' as const },
    ]
    expect(buildTaskChanges(task, { ...unchanged, name: ' Pour slab L2 ' }, team)).toEqual({
      patch: { name: 'Pour slab L2' },
      team,
    })
    expect(buildTaskChanges(task, { ...unchanged, startAt: '2026-11-21' }, sameTeam)).toEqual({
      patch: { startAt: new Date(2026, 10, 21).toISOString() },
      team: null,
    })
  })

  it('takes a name of 160 characters and refuses 161 with nameMax', () => {
    expect(issues({ ...valid, name: 'x'.repeat(160) })).toEqual([])
    expect(issues({ ...valid, name: 'x'.repeat(161) })).toEqual(['max'])
  })

  it('takes a description of 2000 characters and refuses 2001 with descriptionMax', () => {
    const schema = makeTaskSchema(messages)
    const messagesOf = (description: string) =>
      schema.safeParse({ ...valid, description }).error?.issues.map((issue) => issue.message) ?? []
    expect(messagesOf('d'.repeat(2000))).toEqual([])
    expect(messagesOf('d'.repeat(2001))).toEqual(['descMax'])
  })

  it('aligns the limits with the API: name 160, description 2000, other long texts still 500', () => {
    expect(TEXT_LIMITS.taskName).toBe(160)
    expect(TEXT_LIMITS.taskDescription).toBe(2000)
    expect(TEXT_LIMITS.longText).toBe(500)
  })

  it('patches a changed color, sends an empty color to reset it, and skips an unchanged one', () => {
    const same = {
      name: task.name,
      startAt: instantToLocalInput(task.startAt),
      dueAt: instantToLocalInput(task.dueAt),
    }
    expect(buildTaskChanges(task, { ...same, color: '#3b82f6' }, sameTeam).patch).toEqual({ color: '#3b82f6' })
    expect(buildTaskChanges({ ...task, color: '#3b82f6' }, { ...same, color: '' }, sameTeam).patch).toEqual({ color: '' })
    expect(buildTaskChanges({ ...task, color: '#3b82f6' }, { ...same, color: '#3b82f6' }, sameTeam).patch).toEqual({})
  })
})
