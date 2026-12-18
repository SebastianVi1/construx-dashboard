import { formatMessage, type Messages } from '../../i18n'
import type { Task } from './tasksApi'

/**
 * Where the task page lives and where it goes back to (contract §6.2). `returnTo` is the opener's
 * `pathname + search`, carried in the query so it survives a reload. It is only followed when it stays inside the app.
 */

const part = encodeURIComponent

function phasePath(siteId: string, goalId: string): string {
  return `/sites/${part(siteId)}/phases/${part(goalId)}`
}

/** The create page; `parentId` makes the new task a child of that task. */
export function newTaskPath(siteId: string, goalId: string, { parentId, returnTo }: { parentId?: string; returnTo: string }): string {
  const query = new URLSearchParams()
  if (parentId) query.set('parent', parentId)
  query.set('returnTo', returnTo)
  return `${phasePath(siteId, goalId)}/tasks/new?${query.toString()}`
}

/** The edit page of a task. */
export function editTaskPath(task: Pick<Task, 'projectId' | 'goalId' | 'id'>, returnTo: string): string {
  const query = new URLSearchParams({ returnTo })
  return `${phasePath(task.projectId, task.goalId)}/tasks/${part(task.id)}/edit?${query.toString()}`
}

/** Whitespace or a control character: browsers strip some of them inside URLs, so `/\t/x` could become `//x`. */
function hasUnsafeCharacter(raw: string): boolean {
  for (const character of raw) {
    const code = character.charCodeAt(0)
    if (code <= 0x20 || code === 0x7f || /\s/.test(character)) return true
  }
  return false
}

/**
 * `raw` when it is a path of this app (starts with `/`, not `//` or `/\`, no whitespace), else `fallback`. Anything
 * that could leave the origin (`//host`, `https:`, `javascript:`) falls back.
 */
export function safeReturnTo(raw: string | null | undefined, fallback: string): string {
  if (!raw || !raw.startsWith('/')) return fallback
  if (raw.startsWith('//') || raw.startsWith('/\\')) return fallback
  return hasUnsafeCharacter(raw) ? fallback : raw
}

/** Without a usable `returnTo`: create goes back to the Partida page, edit to the task page. */
export function fallbackReturn(siteId: string, goalId: string, taskId?: string): string {
  return taskId ? `${phasePath(siteId, goalId)}/tasks/${part(taskId)}` : phasePath(siteId, goalId)
}

/** Tasks a Concept selection created, announced by the Partida page it returns to. */
export type SavedSelectionNotice = { taskCount: number; subpartidaCount: number }

/**
 * The notice the task page (or the Concept selection page, with `selection`) leaves in the navigation state for the
 * screen it returns to.
 */
export type SavedTask = { name: string; created: boolean; selection?: SavedSelectionNotice }

function selectionOf(value: unknown): SavedSelectionNotice | null {
  if (typeof value !== 'object' || value === null) return null
  if (!('taskCount' in value) || !('subpartidaCount' in value)) return null
  const { taskCount, subpartidaCount } = value
  return typeof taskCount === 'number' && typeof subpartidaCount === 'number' ? { taskCount, subpartidaCount } : null
}

/** The `savedTask` notice of a navigation state, or null when the state holds none. */
export function savedTaskOf(state: unknown): SavedTask | null {
  if (typeof state !== 'object' || state === null || !('savedTask' in state)) return null
  const saved: unknown = state.savedTask
  if (typeof saved !== 'object' || saved === null) return null
  if (!('name' in saved) || !('created' in saved)) return null
  const { name, created } = saved
  if (typeof name !== 'string' || typeof created !== 'boolean') return null
  const selection = 'selection' in saved ? selectionOf(saved.selection) : null
  return selection ? { name, created, selection } : { name, created }
}

/** The words of a saved notice: tasks added by a selection, a task added, or a task saved. */
export function savedTaskText(saved: SavedTask, messages: Messages): string {
  if (saved.selection) {
    return formatMessage(messages.selection.created, {
      count: saved.selection.taskCount,
      subpartidas: saved.selection.subpartidaCount,
    })
  }
  return saved.created ? formatMessage(messages.tasks.created, { name: saved.name }) : messages.tasks.saved
}
