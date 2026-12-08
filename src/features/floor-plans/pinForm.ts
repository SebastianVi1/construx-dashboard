import { TEXT_LIMITS } from '../../components/form'
import { MAX_PIN_PHOTOS } from './pinPhoto'
import type { Pin, PinKind } from './pinsApi'

export const PIN_TITLE_MAX = TEXT_LIMITS.pinTitle
export const PIN_DESCRIPTION_MAX = TEXT_LIMITS.longText

/** No task, a task that already exists, or a new task in a phase. */
export type TaskMode = 'none' | 'existing' | 'new'

/** The task of an issue as the form holds it; only the field of the chosen mode matters. */
export type TaskChoice = {
  mode: TaskMode
  /** The existing task, for mode `existing`. Empty: not picked yet. */
  activityId: string
  /** The phase of the new task, for mode `new`. Empty: the first phase. */
  goalId: string
}

export const NO_TASK: TaskChoice = { mode: 'none', activityId: '', goalId: '' }

export type PinValues = {
  kind: PinKind
  title: string
  description: string
  /** Empty string: nobody. */
  assigneeMembershipId: string
  /** Photos picked so far, uploaded or not. */
  photoCount: number
  task: TaskChoice
}

export type PinErrorKey =
  | 'titleRequired'
  | 'titleMax'
  | 'descriptionMax'
  | 'photoRequired'
  | 'photoLimit'
  | 'taskRequired'
  | 'goalRequired'
export type PinErrors = Partial<Record<'title' | 'description' | 'photos' | 'task', PinErrorKey>>

/** The rules the API applies to a new pin, so the form can show them before anything is uploaded. */
export function pinErrors(values: PinValues): PinErrors {
  const errors: PinErrors = {}
  const title = values.title.trim()
  if (values.kind === 'ISSUE' && title.length === 0) errors.title = 'titleRequired'
  else if (title.length > PIN_TITLE_MAX) errors.title = 'titleMax'
  if (values.description.trim().length > PIN_DESCRIPTION_MAX) errors.description = 'descriptionMax'
  if (values.kind === 'PHOTO' && values.photoCount === 0) errors.photos = 'photoRequired'
  else if (values.photoCount > MAX_PIN_PHOTOS) errors.photos = 'photoLimit'
  if (values.kind === 'ISSUE' && values.task.mode === 'existing' && values.task.activityId === '') {
    errors.task = 'taskRequired'
  } else if (values.kind === 'ISSUE' && values.task.mode === 'new' && values.task.goalId === '') {
    errors.task = 'goalRequired'
  }
  return errors
}

/**
 * The task part of a pin as the API takes it. Only an issue has one, and an existing task and a new one are never
 * both sent. An unlinked issue sends null, which on update removes the link.
 */
export function taskInput(values: Pick<PinValues, 'kind' | 'task'>): {
  activityId: string | null
  newTask: { goalId: string } | null
} {
  if (values.kind !== 'ISSUE') return { activityId: null, newTask: null }
  if (values.task.mode === 'existing') return { activityId: values.task.activityId || null, newTask: null }
  if (values.task.mode === 'new') return { activityId: null, newTask: { goalId: values.task.goalId } }
  return { activityId: null, newTask: null }
}

/**
 * The mode a new issue starts in: a new task when the caller may create tasks and the site has a phase to put it
 * in; otherwise no task. People who cannot create tasks are not offered it.
 */
export function defaultTaskMode({ canCreate, hasPhases }: { canCreate: boolean; hasPhases: boolean }): TaskMode {
  return canCreate && hasPhases ? 'new' : 'none'
}

/** The text fields as the API takes them: trimmed, blanks as null, no assignee on a progress photo. */
export function pinInput(values: PinValues): {
  title: string | null
  description: string | null
  assigneeMembershipId: string | null
} {
  return {
    title: values.title.trim() || null,
    description: values.description.trim() || null,
    assigneeMembershipId: values.kind === 'ISSUE' && values.assigneeMembershipId ? values.assigneeMembershipId : null,
  }
}

/** Closed issues clutter the plan, so they show only on request; progress photos always show. */
export function visiblePins(pins: Pin[], { showClosed }: { showClosed: boolean }): Pin[] {
  return showClosed ? pins : pins.filter((pin) => pin.status !== 'CLOSED')
}

/** The nearest point on the plan image, for a tap that lands just outside it. */
export function clampToBounds(x: number, y: number, width: number, height: number): [number, number] {
  return [Math.min(Math.max(x, 0), width), Math.min(Math.max(y, 0), height)]
}

/** The CSS modifier that colours a pin: its kind, and for issues their status. */
export function pinVariant(pin: Pick<Pin, 'kind' | 'status'>): string {
  return pin.kind === 'PHOTO' ? 'photo' : `issue-${(pin.status ?? 'OPEN').toLowerCase()}`
}
