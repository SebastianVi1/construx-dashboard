import { describe, expect, it } from 'bun:test'
import {
  editTaskPath,
  fallbackReturn,
  newTaskPath,
  safeReturnTo,
  savedTaskOf,
} from '../../../features/tasks/taskFormRoute'

/** The path and query of an app URL, decoded as the router reads them. */
function read(path: string) {
  const url = new URL(path, 'http://app.localhost')
  return { pathname: url.pathname, parent: url.searchParams.get('parent'), returnTo: url.searchParams.get('returnTo') }
}

const opener = '/sites/s-1/phases/g-1?view=tree'

describe('newTaskPath', () => {
  it('points at the create page with the opener as returnTo', () => {
    const path = newTaskPath('s-1', 'g-1', { returnTo: opener })
    expect(read(path)).toEqual({ pathname: '/sites/s-1/phases/g-1/tasks/new', parent: null, returnTo: opener })
  })

  it('carries the parent task when the new task goes inside one', () => {
    expect(read(newTaskPath('s-1', 'g-1', { parentId: 't-9', returnTo: opener })).parent).toBe('t-9')
  })

  it('omits parent when absent and encodes ids and returnTo', () => {
    const path = newTaskPath('s 1', 'g/1', { returnTo: '/a?b=c&d=e' })
    expect(path).not.toContain('parent=')
    expect(path.startsWith('/sites/s%201/phases/g%2F1/tasks/new?')).toBe(true)
    expect(path).not.toContain('&d=e')
    expect(read(path).returnTo).toBe('/a?b=c&d=e')
  })
})

describe('editTaskPath', () => {
  it('points at the edit page of the task with returnTo', () => {
    const path = editTaskPath({ projectId: 's-1', goalId: 'g-1', id: 't-1' }, '/sites/s-1/phases/g-1/tasks/t-1')
    expect(read(path)).toEqual({
      pathname: '/sites/s-1/phases/g-1/tasks/t-1/edit',
      parent: null,
      returnTo: '/sites/s-1/phases/g-1/tasks/t-1',
    })
  })
})

describe('safeReturnTo', () => {
  const fallback = '/sites/s-1/phases/g-1'

  it('accepts an app path with its query', () => {
    expect(safeReturnTo('/sites/x/phases/y?view=tree', fallback)).toBe('/sites/x/phases/y?view=tree')
  })

  const unsafe: Array<[string, string | null | undefined]> = [
    ['a protocol-relative URL', '//evil.example'],
    ['a backslash after the slash', '/\\evil'],
    ['an absolute URL', 'https://evil.example'],
    ['a javascript: URL', 'javascript:alert(1)'],
    ['an empty value', ''],
    ['a missing value', null],
    ['undefined', undefined],
    ['a relative path', 'sites/x'],
    ['a tab that browsers strip into //', '/\t/evil.example'],
    ['a newline', '/\n/evil.example'],
  ]

  for (const [name, raw] of unsafe) {
    it(`rejects ${name} and returns the fallback`, () => {
      expect(safeReturnTo(raw, fallback)).toBe(fallback)
    })
  }
})

describe('fallbackReturn', () => {
  it('create goes back to the Partida page', () => {
    expect(fallbackReturn('s-1', 'g-1')).toBe('/sites/s-1/phases/g-1')
  })

  it('edit goes back to the task page', () => {
    expect(fallbackReturn('s-1', 'g-1', 't-1')).toBe('/sites/s-1/phases/g-1/tasks/t-1')
  })
})

describe('savedTaskOf', () => {
  it('reads the saved notice the task page leaves in the navigation state', () => {
    expect(savedTaskOf({ savedTask: { name: 'Muro', created: true } })).toEqual({ name: 'Muro', created: true })
    expect(savedTaskOf({ savedTask: { name: 'Muro', created: false } })).toEqual({ name: 'Muro', created: false })
  })

  it('ignores any other state', () => {
    expect(savedTaskOf(null)).toBeNull()
    expect(savedTaskOf(undefined)).toBeNull()
    expect(savedTaskOf({ deletedRole: 'X' })).toBeNull()
    expect(savedTaskOf({ savedTask: { name: 3, created: true } })).toBeNull()
    expect(savedTaskOf({ savedTask: { name: 'Muro' } })).toBeNull()
  })
})
