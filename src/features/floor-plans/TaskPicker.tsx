import type { RemoteStatus } from '../../components/data/useRemoteData'
import { useLocale } from '../../i18n'
import type { Goal } from '../goals/goalsApi'
import type { Task } from '../tasks/tasksApi'
import type { TaskChoice, TaskMode } from './pinForm'
import type { PinTask } from './pinsApi'
import { taskOptionGroups, withCurrentTask } from './taskOptions'

/** What the caller may do with the task of an issue: link one that exists, and create one. */
export type TaskAccess = { canLink: boolean; canCreate: boolean }

type Loaded<T> = { data: T | undefined; status: RemoteStatus }

interface TaskPickerProps {
  /** Prefixes the element ids, so two pickers on one page do not clash. */
  idPrefix: string
  /** The choice, with the new task's phase already filled in. */
  value: TaskChoice
  onChange: (next: TaskChoice) => void
  access: TaskAccess
  phases: Loaded<Goal[]>
  tasks: Loaded<Record<string, Task[]>>
  /** The task the pin has now, kept in the list while it is edited. */
  current: PinTask | null
  disabled: boolean
  /** Set on a new pin, whose title and details come from the picked task; says so under the choice. */
  titleFromTask?: boolean
}

/**
 * The task of an issue: none, a task that exists, or a new one in a phase. Shows only the choices the caller has,
 * and nothing at all when there is only "none".
 */
export function TaskPicker({
  idPrefix,
  value,
  onChange,
  access,
  phases,
  tasks,
  current,
  disabled,
  titleFromTask = false,
}: TaskPickerProps) {
  const { messages: m } = useLocale()
  const t = m.floorPlans.pins.task

  const modes: TaskMode[] = ['none']
  if (access.canLink) modes.push('existing')
  if (access.canCreate) modes.push('new')
  if (modes.length === 1) return null

  const phaseList = phases.data ?? []
  const groups = withCurrentTask(taskOptionGroups(phaseList, tasks.data ?? {}), current)
  const loading = phases.status === 'loading' || tasks.status === 'loading'
  const failed = phases.status === 'error' || tasks.status === 'error'

  return (
    <div className="form-field">
      <span className="form-field__label">{t.label}</span>
      <div className="fp-segmented" role="group" aria-label={t.label}>
        {modes.map((mode) => (
          <button
            key={mode}
            type="button"
            className="fp-segmented__option"
            aria-pressed={value.mode === mode}
            disabled={disabled}
            onClick={() => onChange({ ...value, mode })}
          >
            {t.mode[mode]}
          </button>
        ))}
      </div>

      {value.mode === 'existing' ? (
        <>
          <label className="form-field__label" htmlFor={`${idPrefix}-task`}>{t.pickLabel}</label>
          <select
            id={`${idPrefix}-task`}
            className="form-field__control"
            value={value.activityId}
            disabled={disabled || loading}
            onChange={(e) => onChange({ ...value, activityId: e.target.value })}
          >
            <option value="">{loading ? t.loading : t.pickPlaceholder}</option>
            {groups.map((group) => (
              <optgroup key={group.goalId} label={group.goalName}>
                {group.options.map((option) => (
                  <option key={option.id} value={option.id}>{option.name}</option>
                ))}
              </optgroup>
            ))}
          </select>
          {failed ? <p className="form-field__error">{t.loadError}</p> : null}
          {!failed && !loading && groups.length === 0 ? <p className="form-field__hint">{t.noTasks}</p> : null}
          {titleFromTask && value.activityId ? <p className="form-field__hint">{t.fromTask}</p> : null}
        </>
      ) : null}

      {value.mode === 'new' ? (
        <>
          <label className="form-field__label" htmlFor={`${idPrefix}-phase`}>{t.phaseLabel}</label>
          <select
            id={`${idPrefix}-phase`}
            className="form-field__control"
            value={value.goalId}
            disabled={disabled || phaseList.length === 0}
            onChange={(e) => onChange({ ...value, goalId: e.target.value })}
          >
            {phaseList.map((phase) => (
              <option key={phase.id} value={phase.id}>{phase.name}</option>
            ))}
          </select>
          <p className="form-field__hint">
            {phaseList.length > 0 ? t.newHint : loading ? t.loading : t.noPhases}
          </p>
        </>
      ) : null}
    </div>
  )
}
