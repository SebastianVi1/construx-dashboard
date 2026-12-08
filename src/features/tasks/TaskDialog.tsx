import { useState } from 'react'
import { Form, TEXT_LIMITS, useForm, type FieldConfig } from '../../components/form'
import { Modal } from '../../components/modal'
import { formatMessage, intlLocales, useLocale } from '../../i18n'
import { dueText, instantToLocalInput, localInputToInstant } from '../goals/dueAt'
import type { Goal } from '../goals/goalsApi'
import type { SiteAccess } from '../sites/sitesApi'
import { buildTaskChanges, makeTaskSchema } from './taskForm'
import { addTask, editTask } from './taskSave'
import { taskErrorKind, type PhaseRef, type Task, type TaskErrorKind, type TeamPlace } from './tasksApi'
import { TeamEditor } from './TeamEditor'
import { teamIssue } from './teamRules'
import { BarColorPicker } from '../gantt/BarColorPicker'

type TaskDialogProps = {
  at: PhaseRef
  goal: Goal
  /** People on the site: the only valid team members. */
  people: SiteAccess[]
  /** The task to edit; absent to add one. */
  task?: Task
  /**
   * The task a new one goes inside (ADR 0012). The new task starts with this task's team, and its dates default
   * to this task's span.
   */
  parent?: Task
  /** Dates a new task starts with; default to the whole phase. */
  initialStartAt?: string
  initialDueAt?: string
  /** On edit: which parts the role may change. Creating needs both. */
  canEdit?: boolean
  canReassign?: boolean
  onSaved: (task: Task, created: boolean) => void
  /** A rename went through but the team change after it failed; the dialog stays open. */
  onUpdated?: (task: Task) => void
  onClose: () => void
}

/**
 * Add a task (name, start, due, team) or edit one: name and dates go to
 * PATCH, a changed team to PUT `.../assignees`. A task with child tasks has
 * its dates from them, so only its name, color, description and team change here.
 */
export function TaskDialog({
  at,
  goal,
  people,
  task,
  parent,
  initialStartAt,
  initialDueAt,
  canEdit = true,
  canReassign = true,
  onSaved,
  onUpdated,
  onClose,
}: TaskDialogProps) {
  const { messages: m, locale } = useLocale()
  const t = m.tasks
  const copy = task ? t.editDialog : parent ? { ...t.create, title: t.create.insideTitle, submit: t.create.insideSubmit, pending: t.create.insidePending } : t.create
  const derived = task?.hasChildren === true
  const [errorKind, setErrorKind] = useState<TaskErrorKind>('generic')
  const [team, setTeam] = useState<TeamPlace[]>(() => {
    const source = task?.assignees ?? parent?.assignees ?? []
    return source.map(({ accessId, taskRole }) => ({ accessId, taskRole }))
  })
  const [teamChecked, setTeamChecked] = useState(false)
  const issue = canReassign ? teamIssue(team, { allowEmpty: derived }) : null
  const teamError = teamChecked && issue ? t.validation[issue === 'empty' ? 'teamRequired' : 'teamLead'] : undefined


  const form = useForm({
    initialValues: {
      color: task?.color ?? '',
      description: task?.description ?? '',
      name: task?.name ?? '',
      startAt: instantToLocalInput(task?.startAt ?? initialStartAt ?? goal.startAt),
      dueAt: instantToLocalInput(task?.dueAt ?? initialDueAt ?? goal.dueAt),
    },
    schema: makeTaskSchema(t.validation, goal, m.gantt.invalidColor),
    onSubmit: async (values) => {
      setTeamChecked(true)
      if (issue) {
        document.getElementById('field-team')?.focus()
        return
      }
      try {
        if (!task) {
          const startAt = localInputToInstant(values.startAt) ?? ''
          const dueAt = localInputToInstant(values.dueAt) ?? ''
          onSaved(await addTask(at, { ...values, startAt, dueAt, assignees: team, parentId: parent?.id }), true)
          return
        }
        const changes = buildTaskChanges(task, values, canReassign ? team : task.assignees)
        // A rename can succeed before a failed team change; onPartial keeps the list truthful.
        onSaved(await editTask(at, task, changes, { onPartial: onUpdated }), false)
      } catch (error) {
        setErrorKind(taskErrorKind(error))
        throw error
      }
    },
    onInvalid: (errors) => {
      setTeamChecked(true)
      const first = ['name', 'description', 'startAt', 'dueAt', 'color'].find((name) => errors[name])
      if (first) document.getElementById(`field-${first}`)?.focus()
    },
  })

  const fields: FieldConfig[] = [
    ...(canEdit
      ? ([
          { name: 'name', label: t.field.name, placeholder: t.field.namePlaceholder, autoComplete: 'off', maxLength: TEXT_LIMITS.taskName },
          { name: 'description', label: t.field.description, placeholder: t.field.descriptionPlaceholder, type: 'textarea', autoComplete: 'off', spellCheck: false, rows: 3, maxLength: TEXT_LIMITS.longText },
          ...(derived
            ? []
            : ([
                {
                  name: 'startAt',
                  label: t.field.startAt,
                  type: 'date',
                  hint: formatMessage(t.field.startHint, { date: dueText(goal.startAt, intlLocales[locale]) }),
                },
                {
                  name: 'dueAt',
                  label: t.field.dueAt,
                  type: 'date',
                  hint: formatMessage(t.field.dueHint, { date: dueText(goal.dueAt, intlLocales[locale]) }),
                },
              ] satisfies FieldConfig[])),
        ] satisfies FieldConfig[])
      : []),
  ]

  return (
    <Modal
      title={copy.title}
      description={
        task
          ? copy.description
          : parent
            ? formatMessage(t.create.insideDescription, { task: parent.name })
            : formatMessage(t.create.description, { phase: goal.name })
      }
      onClose={onClose}
    >
      {derived ? <p className="phase-tasks__hint">{t.derivedHint}</p> : null}
      <Form controller={form} fields={fields} submitLabel={copy.submit} pendingLabel={copy.pending}>
        {canEdit ? (
          <BarColorPicker
            value={form.values.color}
            disabled={form.isSubmitting}
            error={form.errors.color}
            simple
            onChange={(color) => form.onChange('color', color)}
            onBlur={() => form.onBlur('color')}
          />
        ) : null}
        {canReassign ? (
          <TeamEditor
            team={team}
            people={people}
            error={teamError}
            disabled={form.isSubmitting}
            onChange={setTeam}
          />
        ) : null}
        {form.submitError ? (
          <p className="form-error" role="alert">
            {t.error[errorKind]}
          </p>
        ) : null}
      </Form>
      <div className="button-row button-row--end modal-actions">
        <button type="button" className="button" onClick={onClose}>
          {t.cancel}
        </button>
      </div>
    </Modal>
  )
}
