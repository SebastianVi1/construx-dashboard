import { describe, expect, it } from 'bun:test'
import {
  addToTeam,
  changeTaskRole,
  isLead,
  isOnTeam,
  myTaskRole,
  removeFromTeam,
  sameTeam,
  sortTeam,
  taskSaveAssigns,
  teamIssue,
} from '../../../features/tasks/teamRules'
import type { Task, TeamPlace } from '../../../features/tasks/tasksApi'

const task: Pick<Task, 'assignees'> = {
  assignees: [
    { accessId: 'a-1', membershipId: 'm-1', fullName: 'Ana', avatarUrl: null, taskRole: 'LEAD' },
    { accessId: 'a-2', membershipId: 'm-2', fullName: 'Bob', avatarUrl: null, taskRole: 'CREW' },
  ],
}

describe('team rules', () => {
  it('the first person added leads; the next ones join as crew; nobody twice', () => {
    const one = addToTeam([], 'a-1')
    expect(one).toEqual([{ accessId: 'a-1', taskRole: 'LEAD' }])
    const two = addToTeam(one, 'a-2')
    expect(two).toEqual([
      { accessId: 'a-1', taskRole: 'LEAD' },
      { accessId: 'a-2', taskRole: 'CREW' },
    ])
    expect(addToTeam(two, 'a-2')).toBe(two)
  })

  it('making someone the Lead moves the previous Lead to foreman, so there is always one', () => {
    const team: TeamPlace[] = [
      { accessId: 'a-1', taskRole: 'LEAD' },
      { accessId: 'a-2', taskRole: 'CREW' },
    ]
    expect(changeTaskRole(team, 'a-2', 'LEAD')).toEqual([
      { accessId: 'a-1', taskRole: 'FOREMAN' },
      { accessId: 'a-2', taskRole: 'LEAD' },
    ])
    expect(changeTaskRole(team, 'a-2', 'FOREMAN')).toEqual([
      { accessId: 'a-1', taskRole: 'LEAD' },
      { accessId: 'a-2', taskRole: 'FOREMAN' },
    ])
  })

  it('removing the Lead hands the lead to the most senior person left', () => {
    const team: TeamPlace[] = [
      { accessId: 'a-1', taskRole: 'LEAD' },
      { accessId: 'a-2', taskRole: 'CREW' },
      { accessId: 'a-3', taskRole: 'FOREMAN' },
    ]
    expect(removeFromTeam(team, 'a-1')).toEqual([
      { accessId: 'a-2', taskRole: 'CREW' },
      { accessId: 'a-3', taskRole: 'LEAD' },
    ])
    expect(removeFromTeam(team, 'a-2')).toEqual([
      { accessId: 'a-1', taskRole: 'LEAD' },
      { accessId: 'a-3', taskRole: 'FOREMAN' },
    ])
    expect(removeFromTeam([{ accessId: 'a-1', taskRole: 'LEAD' }], 'a-1')).toEqual([])
  })

  it('a team may be empty, but with people it needs exactly one Lead, like the server', () => {
    expect(teamIssue([])).toBeNull()
    expect(teamIssue([{ accessId: 'a-1', taskRole: 'CREW' }])).toBe('lead')
    expect(
      teamIssue([
        { accessId: 'a-1', taskRole: 'LEAD' },
        { accessId: 'a-2', taskRole: 'LEAD' },
      ]),
    ).toBe('lead')
    expect(teamIssue([{ accessId: 'a-1', taskRole: 'LEAD' }])).toBeNull()
  })

  it('compares teams by people and roles, in any order', () => {
    const team: TeamPlace[] = [
      { accessId: 'a-1', taskRole: 'LEAD' },
      { accessId: 'a-2', taskRole: 'CREW' },
    ]
    expect(sameTeam(team, team.toReversed())).toBe(true)
    expect(sameTeam(team, [{ accessId: 'a-1', taskRole: 'LEAD' }])).toBe(false)
    expect(sameTeam(team, changeTaskRole(team, 'a-2', 'FOREMAN'))).toBe(false)
  })

  it('sorts a team most senior first, keeping the order inside a role', () => {
    expect(
      sortTeam([
        { accessId: 'c', taskRole: 'CREW' },
        { accessId: 'l', taskRole: 'LEAD' },
        { accessId: 'f', taskRole: 'FOREMAN' },
        { accessId: 'c2', taskRole: 'CREW' },
      ]).map((place) => place.accessId),
    ).toEqual(['l', 'f', 'c', 'c2'])
  })

  it('finds the caller in a task team by membership id', () => {
    expect(isOnTeam(task, 'm-2')).toBe(true)
    expect(isOnTeam(task, 'm-9')).toBe(false)
    expect(isOnTeam(task, null)).toBe(false)
    expect(isLead(task, 'm-1')).toBe(true)
    expect(isLead(task, 'm-2')).toBe(false)
    expect(myTaskRole(task, 'm-2')).toBe('CREW')
    expect(myTaskRole(task, null)).toBeNull()
  })
})

describe('taskSaveAssigns (ticks off the guide step "Create a task and assign it")', () => {
  it('counts a task the server saved with someone on its team', () => {
    expect(taskSaveAssigns(task)).toBe(true)
    expect(taskSaveAssigns({ assignees: [task.assignees[0]] })).toBe(true)
  })

  it('does not count a task saved with nobody on its team', () => {
    expect(taskSaveAssigns({ assignees: [] })).toBe(false)
  })

  it('does not count a save that sent no request (an edit with nothing changed)', () => {
    expect(taskSaveAssigns(null)).toBe(false)
  })
})
