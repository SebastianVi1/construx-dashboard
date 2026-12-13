import { afterEach, describe, expect, it, mock } from 'bun:test'
import type { AxiosInstance } from 'axios'
import { ApiError, configureHttp } from '../../../lib/http'
import {
  completeTask,
  createTask,
  deleteTask,
  getTask,
  listMyTasks,
  listTasks,
  setTaskBudget,
  setTaskTeam,
  reopenTask,
  startTask,
  taskErrorKind,
  updateTask,
  type Task,
} from '../../../features/tasks/tasksApi'

type Config = { withCredentials?: boolean; headers?: Record<string, string> }

const csrfOk = { data: { headerName: 'X-XSRF-TOKEN', token: 'proof' } }
const task: Task = {
  id: 't-1',
  goalId: 'g-1',
  projectId: 'p-1',
  name: 'Pour slab level 1',
  startAt: '2026-11-20T08:00:00Z',
  dueAt: '2026-12-01T18:00:00Z',
  status: 'TODO',
  completedAt: null,
  assignees: [{ accessId: 'a-1', membershipId: 'm-1', fullName: 'Ana Perez', avatarUrl: null, taskRole: 'LEAD' }],
  allocatedBudget: null,
  spent: null,
  parentId: null,
  position: 0,
  hasChildren: false,
}
const base = '/api/organizations/org-1/projects/p-1/goals/g-1/activities'

function stubApi(responses: { get?: (url: string) => unknown; send?: () => unknown } = {}) {
  const get = mock(async (url: string) => (url.endsWith('/auth/csrf') ? csrfOk : responses.get?.(url)))
  const send = mock(async () => responses.send?.())
  const client = { get, post: send, patch: send, put: send, delete: send }
  configureHttp({ client: client as unknown as AxiosInstance, baseUrl: '/api' })
  return { get, send }
}

const at = { organizationId: 'org-1', siteId: 'p-1', goalId: 'g-1' }

describe('tasks API', () => {
  afterEach(() => mock.restore())

  it('setTaskBudget: puts the amount on the task budget endpoint', async () => {
    const { send } = stubApi({ send: () => ({ status: 200, data: { ...task, allocatedBudget: 120.25 } }) })
    expect((await setTaskBudget(at, 't-1', 120.25)).allocatedBudget).toBe(120.25)
    const [url, body] = send.mock.calls[0] as unknown as [string, unknown]
    expect(url).toBe(`${base}/t-1/budget`)
    expect(body).toEqual({ allocatedBudget: 120.25 })
  })

  it('reads tasks without a budget field as no budget', async () => {
    const bare: Partial<Task> = { ...task }
    delete bare.allocatedBudget
    stubApi({ get: () => ({ status: 200, data: [bare] }) })
    expect((await listTasks(at))[0].allocatedBudget).toBeNull()
  })

  it('includes an optional color when creating a record from the dialog', async () => {
    const { send } = stubApi({ send: () => ({ status: 201, data: { ...task, color: '#3b82f6' } }) })
    expect((await createTask(at, { name: task.name, startAt: task.startAt, dueAt: task.dueAt, assignees: [{ accessId: 'a-1', taskRole: 'LEAD' }], color: '#3b82f6' })).color).toBe('#3b82f6')
    expect((send.mock.calls[0] as unknown as [string, { color: string }])[1].color).toBe('#3b82f6')
  })

  it('reloads independent colors and resets only the selected bar', async () => {
    const colored = { ...task, color: '#123abc' }
    const other = { ...task, id: 'other', color: '#abcdef' }
    const { send } = stubApi({
      get: () => ({ status: 200, data: [colored, other] }),
      send: () => ({ status: 200, data: { ...task, color: null } }),
    })
    expect(await listTasks(at)).toEqual([colored, other])
    expect((await updateTask(at, 't-1', { color: '' })).color).toBeNull()
    expect((send.mock.calls[0] as unknown as [string, unknown])[1]).toEqual({ color: '' })
  })

  it('persists an individual bar color and reads it from the response', async () => {
    const colored = { ...task, color: '#123abc' }
    const { send } = stubApi({ send: () => ({ status: 200, data: colored }) })
    expect(await updateTask(at, 't-1', { color: '#123abc' })).toEqual(colored)
    expect((send.mock.calls[0] as unknown as [string, unknown])[1]).toEqual({ color: '#123abc' })
  })

  it('listTasks: gets the tasks of a phase without filters', async () => {
    const { get } = stubApi({ get: () => ({ status: 200, data: [task] }) })

    expect(await listTasks(at)).toEqual([task])
    expect(get.mock.calls[0][0]).toBe(base)
  })

  it('listTasks: sends the status and assignee filters as query params', async () => {
    const { get } = stubApi({ get: () => ({ status: 200, data: [] }) })
    await listTasks(at, { status: 'IN_PROGRESS', assigneeAccessId: 'a 1' })

    expect(get.mock.calls[0][0]).toBe(`${base}?status=IN_PROGRESS&assigneeAccessId=a+1`)
  })

  it('listTasks: accepts a done task with completedAt and an assignee without a name', async () => {
    const done = { ...task, status: 'DONE', completedAt: '2026-11-30T10:00:00Z', assignees: [{ ...task.assignees[0], fullName: null }] }
    stubApi({ get: () => ({ status: 200, data: [done] }) })

    expect(await listTasks(at)).toEqual([done as Task])
  })

  it('createTask: posts name, start and due instants and the team with CSRF and expects 201', async () => {
    const { send } = stubApi({ send: () => ({ status: 201, data: task }) })
    await createTask(at, {
      name: ' Pour slab ',
      startAt: '2026-11-20T08:00:00.000Z',
      dueAt: '2026-12-01T18:00:00.000Z',
      assignees: [
        { accessId: 'a-1', taskRole: 'LEAD' },
        { accessId: 'a-2', taskRole: 'CREW' },
      ],
    })

    const [url, body, config] = send.mock.calls[0] as unknown as [string, unknown, Config]
    expect(url).toBe(base)
    expect(body).toEqual({
      name: 'Pour slab',
      startAt: '2026-11-20T08:00:00.000Z',
      dueAt: '2026-12-01T18:00:00.000Z',
      assignees: [
        { accessId: 'a-1', taskRole: 'LEAD' },
        { accessId: 'a-2', taskRole: 'CREW' },
      ],
    })
    expect(config.headers?.['X-XSRF-TOKEN']).toBe('proof')
  })

  it('updateTask: patches name and due only', async () => {
    const { send } = stubApi({ send: () => ({ status: 200, data: task }) })
    await updateTask(at, 't-1', { dueAt: '2026-12-02T18:00:00.000Z' })

    const [url, body] = send.mock.calls[0] as unknown as [string, unknown]
    expect(url).toBe(`${base}/t-1`)
    expect(body).toEqual({ dueAt: '2026-12-02T18:00:00.000Z' })
  })

  it('updateTask: moves start and due together in one patch', async () => {
    const { send } = stubApi({ send: () => ({ status: 200, data: task }) })
    await updateTask(at, 't-1', { startAt: '2026-11-21T08:00:00.000Z', dueAt: '2026-12-02T18:00:00.000Z' })

    expect((send.mock.calls[0] as unknown as [string, unknown])[1]).toEqual({
      startAt: '2026-11-21T08:00:00.000Z',
      dueAt: '2026-12-02T18:00:00.000Z',
    })
  })

  it('setTaskTeam: puts the whole team on the assignees endpoint', async () => {
    const { send } = stubApi({ send: () => ({ status: 200, data: task }) })
    await setTaskTeam(at, 't-1', [
      { accessId: 'a-2', taskRole: 'LEAD' },
      { accessId: 'a-1', taskRole: 'FOREMAN' },
    ])

    const [url, body] = send.mock.calls[0] as unknown as [string, unknown]
    expect(url).toBe(`${base}/t-1/assignees`)
    expect(body).toEqual({
      assignees: [
        { accessId: 'a-2', taskRole: 'LEAD' },
        { accessId: 'a-1', taskRole: 'FOREMAN' },
      ],
    })
  })

  it('getTask: reads one task with its phase and site names', async () => {
    const { get } = stubApi({ get: () => ({ status: 200, data: { ...task, goalName: 'Structure', projectName: 'Tower' } }) })
    const loaded = await getTask(at, 't 1')
    expect(get.mock.calls[0][0]).toBe(`${base}/t%201`)
    expect(loaded.goalName).toBe('Structure')
    expect(loaded.projectName).toBe('Tower')
    expect(loaded.assignees[0].taskRole).toBe('LEAD')
  })

  it('accepts a task without a team (a task with children may have none) and rejects an unknown task role', async () => {
    stubApi({ get: () => ({ status: 200, data: { ...task, assignees: [] } }) })
    expect((await getTask(at, 't-1')).assignees).toEqual([])
    stubApi({ get: () => ({ status: 200, data: { ...task, assignees: [{ ...task.assignees[0], taskRole: 'BOSS' }] } }) })
    await expect(getTask(at, 't-1')).rejects.toThrow()
  })

  it('startTask and completeTask: post to the transition and parse the updated task', async () => {
    const { send } = stubApi({ send: () => ({ status: 200, data: { ...task, status: 'IN_PROGRESS' } }) })

    expect((await startTask(at, 't-1')).status).toBe('IN_PROGRESS')
    await completeTask(at, 't-1')
    expect((send.mock.calls[0] as unknown as [string])[0]).toBe(`${base}/t-1/start`)
    expect((send.mock.calls[1] as unknown as [string])[0]).toBe(`${base}/t-1/complete`)
  })

  it('reopenTask: posts the trimmed reason to the reopen transition and parses the updated task', async () => {
    const { send } = stubApi({ send: () => ({ status: 200, data: { ...task, status: 'IN_PROGRESS' } }) })

    expect((await reopenTask(at, 't-1', '  Marked by mistake  ')).status).toBe('IN_PROGRESS')
    const [url, body] = send.mock.calls[0] as unknown as [string, unknown]
    expect(url).toBe(`${base}/t-1/reopen`)
    expect(body).toEqual({ reason: 'Marked by mistake' })
  })

  it('deleteTask: deletes one task and expects 204', async () => {
    const { send } = stubApi({ send: () => ({ status: 204, data: '' }) })
    await deleteTask(at, 't-1')

    expect((send.mock.calls[0] as unknown as [string])[0]).toBe(`${base}/t-1`)
  })

  it('listMyTasks: gets the caller’s tasks across sites, with an optional status filter', async () => {
    const { get } = stubApi({ get: () => ({ status: 200, data: [task] }) })

    expect(await listMyTasks('org-1')).toEqual([task])
    await listMyTasks('org-1', 'DONE')
    expect(get.mock.calls[0][0]).toBe('/api/organizations/org-1/activities/mine')
    expect(get.mock.calls[1][0]).toBe('/api/organizations/org-1/activities/mine?status=DONE')
  })
})

describe('task error kinds', () => {
  it('maps a task failure to a message kind', () => {
    expect(taskErrorKind(new ApiError(400, undefined, 'INVALID_ARGUMENT'))).toBe('afterPhase')
    expect(taskErrorKind(new ApiError(400, undefined, 'VALIDATION_FAILED'))).toBe('invalid')
    expect(taskErrorKind(new ApiError(404, undefined, 'NOT_FOUND'))).toBe('notFound')
    expect(taskErrorKind(new ApiError(409, undefined, 'STATE_CONFLICT'))).toBe('transition')
    expect(taskErrorKind(new ApiError(401))).toBe('session')
    expect(taskErrorKind(new ApiError(403))).toBe('forbidden')
    expect(taskErrorKind(new ApiError(500))).toBe('generic')
    expect(taskErrorKind('boom')).toBe('generic')
  })
})
