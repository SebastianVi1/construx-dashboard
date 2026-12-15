import { useEffect, useId, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { z } from 'zod'
import { useRemoteData } from '../../components/data/useRemoteData'
import { Field, TEXT_LIMITS, useForm, type FieldConfig } from '../../components/form'
import { ArrowLeftIcon } from '../../components/icons'
import { Notice, SkeletonForm } from '../../components/page'
import { useCurrency } from '../../currency'
import { formatMessage, intlLocales, useLocale } from '../../i18n'
import { BarColorPicker } from '../gantt/BarColorPicker'
import { dueText, instantToLocalInput, localInputToInstant } from '../goals/dueAt'
import { listGoals, type Goal } from '../goals/goalsApi'
import { useCurrentOrganization } from '../organizations/organizations-context'
import { usePermissions } from '../permissions'
import { Avatar } from '../profile/Avatar'
import '../profile/profile.css'
import { listSiteAccess, type SiteAccess } from '../sites/sitesApi'
import { TaskRoleBadge } from './TaskBits'
import { BudgetDraft, DescriptionSourceField } from './TaskConceptDraft'
import {
  availableForTask,
  budgetErrorText,
  conceptDraftErrors,
  conceptFieldIds,
  conceptFieldOrder,
  draftPlannedCost,
  initialConceptDraft,
  taskConceptActions,
  taskConceptErrorText,
  taskSaveErrorText,
  type BudgetSource,
  type ConceptDraft,
} from './taskConceptRules'
import { TaskConceptSection } from './TaskConceptSection'
import { buildTaskChanges, makeTaskSchema } from './taskForm'
import { editTaskPath, fallbackReturn, safeReturnTo } from './taskFormRoute'
import { taskActions } from './taskRules'
import { addTaskWithBudget, budgetStep, editTask, saveBudgetStep } from './taskSave'
import { getTask, taskErrorKind, type PhaseRef, type Task, type TeamPlace } from './tasksApi'
import { TeamEditor } from './TeamEditor'
import { sortTeam, teamIssue } from './teamRules'
import '../sites/sites.css'
import './tasks.css'

/**
 * Add or edit a task on its own page (contract §6.2): create at `.../tasks/new?parent=&returnTo=`, edit at
 * `.../tasks/:taskId/edit?returnTo=`. Saving or cancelling goes back to `returnTo`, replacing this page in history.
 */
export function TaskFormPage() {
  const { siteId, goalId, taskId } = useParams()
  const organization = useCurrentOrganization()
  if (!siteId || !goalId) return null
  // No task id in the key: a partial create switches the URL to the edit page and keeps this page and its draft.
  return (
    <TaskFormLoader
      key={`${organization.id}:${siteId}:${goalId}`}
      at={{ organizationId: organization.id, siteId, goalId }}
      routeTaskId={taskId}
    />
  )
}

const notFound = (error: unknown) => taskErrorKind(error) === 'notFound'

/** Loads the Partida, the Site people, and the parent task or the task being edited; then checks the caller's rights. */
function TaskFormLoader({ at, routeTaskId }: { at: PhaseRef; routeTaskId: string | undefined }) {
  const { messages: m } = useLocale()
  const t = m.tasks
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { access, status: accessStatus, can } = usePermissions()
  // Create or edit is decided once: after a partial create the URL names the task, but this page already holds it.
  const [taskId] = useState(routeTaskId)
  const parentId = taskId ? null : searchParams.get('parent')
  const returnTo = safeReturnTo(searchParams.get('returnTo'), fallbackReturn(at.siteId, at.goalId, taskId))
  const goals = useRemoteData(`${at.organizationId}:${at.siteId}:goals`, () => listGoals(at.organizationId, at.siteId))
  const people = useRemoteData(`${at.organizationId}:${at.siteId}:access`, () => listSiteAccess(at.organizationId, at.siteId))
  const parent = useRemoteData(
    parentId ? `${at.organizationId}:${at.goalId}:${parentId}:task-form-parent` : null,
    () => getTask(at, parentId ?? ''),
    { remember: false, gone: notFound },
  )
  const task = useRemoteData(
    taskId ? `${at.organizationId}:${at.goalId}:${taskId}:task-form` : null,
    () => getTask(at, taskId ?? ''),
    { remember: false, gone: notFound },
  )
  const goal = goals.data?.find((item) => item.id === at.goalId)
  // From the route: after a partial create this is the created task's edit page.
  const heading = routeTaskId ? t.editDialog.title : parentId ? t.create.insideTitle : t.create.title

  useEffect(() => {
    document.title = `${heading} | Construx`
  }, [heading])

  function leave() {
    navigate(returnTo, { replace: true })
  }

  const onSite = people.data && access ? people.data.some((person) => person.membershipId === access.membershipId) : undefined
  const loadedTask = task.data
  const rights = loadedTask ? taskActions(access, loadedTask, { onSite }) : null
  const canEdit = taskId ? rights?.edit === true : can('MANAGE_ACTIVITY', at.siteId, { onSite })
  const canReassign = taskId ? rights?.reassign === true : can('ASSIGN_ACTIVITY', at.siteId, { onSite })
  const conceptEdit = taskConceptActions(access, loadedTask ?? { hasChildren: false }).edit
  const failed = [goals, parent, task].find((remote) => remote.status === 'error')
  // The Site people are needed only to edit the team; without them the rights are checked without `onSite`.
  const peopleFailed = people.status === 'error' && canReassign
  const loading =
    !access || !goals.data || (parentId !== null && parent.status !== 'ready') || (taskId !== undefined && task.status !== 'ready') ||
    (people.status !== 'ready' && people.status !== 'error')

  let body
  if (accessStatus === 'error' || failed || peopleFailed) {
    const missing = failed !== undefined && notFound(failed.error)
    body = missing ? (
      <Notice tone="error">{t.detail.notFound}</Notice>
    ) : (
      <Notice
        tone="error"
        action={{
          label: t.retry,
          onClick: () => {
            goals.reload()
            people.reload()
            parent.reload()
            task.reload()
          },
        }}
      >
        {t.loadError}
      </Notice>
    )
  } else if (loading) {
    body = <SkeletonForm fields={5} />
  } else if (!goal) {
    body = <Notice tone="error">{t.detail.notFound}</Notice>
  } else if (!taskId && !canEdit) {
    body = <Notice tone="error">{t.form.forbiddenCreate}</Notice>
  } else if (taskId && !(canEdit || canReassign || conceptEdit)) {
    body = <Notice tone="error">{t.form.forbiddenEdit}</Notice>
  } else if (parent.data?.hasConcept) {
    body = <Notice tone="error">{t.concept.errors.taskHasConcept}</Notice>
  } else {
    body = (
      <TaskForm
        at={at}
        goal={goal}
        people={people.data ?? []}
        task={loadedTask}
        parent={parent.data}
        canEdit={canEdit}
        canReassign={canReassign}
        returnTo={returnTo}
        onCancel={leave}
      />
    )
  }

  return (
    <div className="page task-form-page">
      <Link className="page-back" to={returnTo} replace>
        <ArrowLeftIcon />
        {t.form.back}
      </Link>
      {body}
    </div>
  )
}

type TaskFormProps = {
  at: PhaseRef
  goal: Goal
  people: SiteAccess[]
  /** The task to edit; absent to add one. */
  task?: Task
  /** The task a new one goes inside: its dates default to this task's span and its team to this task's team. */
  parent?: Task
  /** Name, description, dates and color: `MANAGE_ACTIVITY`. */
  canEdit: boolean
  /** The team: `ASSIGN_ACTIVITY`. */
  canReassign: boolean
  returnTo: string
  onCancel: () => void
}

/** Fields focused, in this order, after a failed save. */
const taskFieldOrder = ['name', 'description', 'startAt', 'dueAt', 'color']

/** The form itself, mounted once its data is loaded so its initial values are the server's. */
function TaskForm({ at, goal, people, task, parent, canEdit, canReassign, returnTo, onCancel }: TaskFormProps) {
  const { messages: m, locale } = useLocale()
  const t = m.tasks
  const f = t.form
  const currency = useCurrency()
  const { money } = currency
  const navigate = useNavigate()
  const { access, can } = usePermissions()
  const formId = useId()
  const titleId = useId()
  // The task as the server last answered: the one being edited, or the one this page created.
  const [current, setCurrent] = useState<Task | undefined>(task)
  // Created during this visit, even if a partial create then switched the page to edit mode.
  const [createdHere, setCreatedHere] = useState(false)
  const [team, setTeam] = useState<TeamPlace[]>(() =>
    (task ?? parent)?.assignees.map(({ accessId, taskRole }) => ({ accessId, taskRole })) ?? [],
  )
  const [teamChecked, setTeamChecked] = useState(false)
  const [draft, setDraft] = useState<ConceptDraft>(() => initialConceptDraft(task, currency))
  const [draftSubmitted, setDraftSubmitted] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [budgetProblem, setBudgetProblem] = useState<string | null>(null)

  const editing = current !== undefined
  const leaf = current?.hasChildren !== true
  const conceptActions = taskConceptActions(access, current ?? { hasChildren: false })
  const manageBudget = can('MANAGE_BUDGET')
  const partidaHasBudget = goal.allocatedBudget !== null
  const hasConcept = current?.hasConcept === true
  // The summary is null without VIEW_PRICES; then the page cannot tell, and the server answers DESCRIPTION_FROM_CONCEPT.
  const linked = hasConcept && current?.concept?.catalogConceptCode != null
  const budgetSection = leaf && manageBudget
  const liveSection = budgetSection && hasConcept && conceptActions.edit
  const draftBudget = budgetSection && !hasConcept
  const canPickConcept = draftBudget && conceptActions.edit && partidaHasBudget
  // Only the description choice sets the catalog source, and it shows only where a concept may be picked.
  const catalogSource = draft.descriptionSource === 'catalog'
  const sources: BudgetSource[] = conceptActions.edit ? ['none', 'typed', 'insumos'] : ['none', 'typed']
  const issue = canReassign ? teamIssue(team) : null
  const teamError = teamChecked && issue ? t.validation.teamLead : undefined
  const copy = editing
    ? { title: t.editDialog.title, description: t.editDialog.description, submit: t.editDialog.submit, pending: t.editDialog.pending }
    : parent
      ? {
          title: t.create.insideTitle,
          description: formatMessage(t.create.insideDescription, { task: parent.name }),
          submit: t.create.insideSubmit,
          pending: t.create.insidePending,
        }
      : {
          title: t.create.title,
          description: formatMessage(t.create.description, { phase: goal.name }),
          submit: t.create.submit,
          pending: t.create.pending,
        }
  const span = task ?? parent ?? goal

  function finish(saved: Task, created: boolean) {
    navigate(returnTo, { replace: true, state: { savedTask: { name: saved.name, created } } })
  }

  /** The task changed on the server while the page stays: a rename before a failed team change, or a concept write. */
  function changed(next: Task) {
    // A linked concept's description is the task's: keep the field in step, so a later unlink starts from that text.
    if (next.concept?.catalogConceptCode != null && next.description !== current?.description) {
      form.onChange('description', next.description ?? '')
    }
    // The concept was removed: the budget it left is now a typed one.
    if (current?.hasConcept && !next.hasConcept) setDraft(initialConceptDraft(next, currency))
    setCurrent(next)
  }

  const form = useForm({
    initialValues: {
      color: task?.color ?? '',
      description: task?.description ?? '',
      name: task?.name ?? '',
      startAt: instantToLocalInput(span.startAt),
      dueAt: instantToLocalInput(span.dueAt),
    },
    // Without MANAGE_ACTIVITY (Finance) the Task section is read-only, so its stored values are not judged.
    schema: canEdit ? makeTaskSchema(t.validation, goal, m.gantt.invalidColor) : storedValues,
    onSubmit: async (values) => {
      setTeamChecked(true)
      setSaveError(null)
      setBudgetProblem(null)
      if (issue) {
        document.getElementById('field-team')?.focus()
        return
      }
      if (draftBudget) {
        setDraftSubmitted(true)
        const errors = conceptDraftErrors(draft, m, currency)
        const first = conceptFieldOrder.find((field) => errors[field])
        if (first) {
          document.getElementById(conceptFieldIds[first])?.focus()
          return
        }
      }
      // With the catalog source, or while linked, the description is the concept's: the server copies it.
      const description = canEdit && !linked && !catalogSource ? values.description : undefined
      const step = draftBudget ? budgetStep(draft, current ?? null, currency) : { kind: 'none' as const }

      if (!current) {
        const startAt = localInputToInstant(values.startAt) ?? ''
        const dueAt = localInputToInstant(values.dueAt) ?? ''
        let result
        try {
          result = await addTaskWithBudget(
            at,
            {
              name: values.name,
              ...(description ? { description } : {}),
              ...(values.color ? { color: values.color } : {}),
              startAt,
              dueAt,
              assignees: team,
              parentId: parent?.id,
            },
            step,
          )
        } catch (error) {
          setSaveError(taskSaveErrorText(error, m))
          throw error
        }
        if (result.failed === null) return finish(result.task, true)
        // The task exists without its budget or concept: become its edit page, so a reload or Back cannot add it twice.
        setCurrent(result.task)
        setCreatedHere(true)
        navigate(editTaskPath(result.task, returnTo), { replace: true })
        setBudgetProblem(
          result.failed === 'concept'
            ? formatMessage(t.concept.errors.createdWithoutConcept, { reason: taskConceptErrorText(result.error, m, money) })
            : formatMessage(f.createdWithoutBudget, { reason: budgetErrorText(result.error, m) }),
        )
        return
      }

      const built = buildTaskChanges(current, { ...values, description }, canReassign ? team : current.assignees)
      const changes = { patch: canEdit ? built.patch : {}, team: canReassign ? built.team : null }
      let saved: Task
      try {
        saved = await editTask(at, current, changes, { onPartial: changed })
      } catch (error) {
        setSaveError(taskSaveErrorText(error, m))
        throw error
      }
      const result = await saveBudgetStep(at, saved, step)
      if (result.failed === null) return finish(result.task, createdHere)
      setCurrent(result.task)
      setBudgetProblem(
        result.failed === 'concept' ? taskConceptErrorText(result.error, m, money) : budgetErrorText(result.error, m),
      )
    },
    onInvalid: (errors) => {
      setTeamChecked(true)
      setDraftSubmitted(true)
      const first = taskFieldOrder.find((name) => errors[name])
      if (first) document.getElementById(`field-${first}`)?.focus()
    },
  })

  const busy = form.isSubmitting
  const field = (config: FieldConfig) => (
    <Field
      config={config}
      value={form.values[config.name] ?? ''}
      error={form.errors[config.name]}
      valid={form.valid[config.name]}
      disabled={busy}
      onChange={(value) => form.onChange(config.name, value)}
      onBlur={() => form.onBlur(config.name)}
    />
  )
  const descriptionInput = canEdit
    ? field({
        name: 'description',
        label: t.field.description,
        placeholder: t.field.descriptionPlaceholder,
        type: 'textarea',
        autoComplete: 'off',
        spellCheck: false,
        rows: 4,
        maxLength: TEXT_LIMITS.taskDescription,
      })
    : <ReadOnlyText label={t.field.description} text={current?.description} />
  const intl = intlLocales[locale]

  return (
    <>
      <header className="page-header task-form__header">
        <div className="page-header__text">
          <h1 id={titleId}>{copy.title}</h1>
          <p>{copy.description}</p>
        </div>
      </header>

      <form id={formId} className="form task-form" noValidate onSubmit={form.onSubmit} aria-labelledby={titleId} aria-busy={busy}>
        <section className="task-form__section" aria-labelledby={`${formId}-task`}>
          <h2 id={`${formId}-task`} className="task-form__title">{f.taskSection}</h2>
          {!leaf ? <p className="phase-tasks__hint">{t.derivedHint}</p> : null}
          {canEdit
            ? field({ name: 'name', label: t.field.name, placeholder: t.field.namePlaceholder, autoComplete: 'off', maxLength: TEXT_LIMITS.taskName })
            : <ReadOnlyText label={t.field.name} text={current?.name} />}
          {linked ? (
            <ReadOnlyText label={t.field.description} text={current?.description} long />
          ) : canPickConcept ? (
            <DescriptionSourceField
              organizationId={at.organizationId}
              siteId={at.siteId}
              draft={draft}
              onChange={(next) => {
                setDraft(next)
                setBudgetProblem(null)
              }}
              showAll={draftSubmitted}
              disabled={busy}
              replacesDescription={editing && Boolean(current?.description)}
              writeSlot={descriptionInput}
            />
          ) : (
            descriptionInput
          )}
          {leaf && canEdit ? (
            <div className="task-form__pair">
              {field({ name: 'startAt', label: t.field.startAt, type: 'date', hint: formatMessage(t.field.startHint, { date: dueText(goal.startAt, intl) }) })}
              {field({ name: 'dueAt', label: t.field.dueAt, type: 'date', hint: formatMessage(t.field.dueHint, { date: dueText(goal.dueAt, intl) }) })}
            </div>
          ) : leaf && current ? (
            <dl className="task-form__facts">
              <div><dt>{t.detail.startAt}</dt><dd className="data-mono">{dueText(current.startAt, intl)}</dd></div>
              <div><dt>{t.detail.dueAt}</dt><dd className="data-mono">{dueText(current.dueAt, intl)}</dd></div>
            </dl>
          ) : null}
          {canEdit ? (
            <BarColorPicker
              value={form.values.color ?? ''}
              disabled={busy}
              error={form.errors.color}
              simple
              onChange={(color) => form.onChange('color', color)}
              onBlur={() => form.onBlur('color')}
            />
          ) : null}
        </section>

        {canReassign || (current && current.assignees.length > 0) ? (
          <section className="task-form__section" aria-labelledby={`${formId}-team`}>
            <h2 id={`${formId}-team`} className="task-form__title">{t.team.title}</h2>
            {canReassign ? (
              <TeamEditor team={team} people={people} error={teamError} disabled={busy} hideLegend onChange={setTeam} />
            ) : (
              <ul className="task-crew__list">
                {sortTeam(current?.assignees ?? []).map((person) => (
                  <li className="task-crew__person" key={person.accessId}>
                    <Avatar fullName={person.fullName} avatarUrl={person.avatarUrl} decorative />
                    <span className="task-crew__name">{person.fullName || t.unnamed}</span>
                    <TaskRoleBadge role={person.taskRole} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
      </form>

      {draftBudget ? (
        <section className="task-form__section" aria-labelledby={`${formId}-budget`}>
          <h2 id={`${formId}-budget`} className="task-form__title">{f.budgetSection}</h2>
          <BudgetDraft
            organizationId={at.organizationId}
            siteId={at.siteId}
            draft={draft}
            onChange={(next) => {
              setDraft(next)
              setBudgetProblem(null)
            }}
            sources={sources}
            showAll={draftSubmitted}
            disabled={busy}
            plannedCost={draftPlannedCost(draft, currency)}
            available={availableForTask(goal, current)}
            partidaHasBudget={partidaHasBudget}
          />
        </section>
      ) : budgetSection && hasConcept && !liveSection ? (
        <section className="task-form__section" aria-labelledby={`${formId}-budget`}>
          <h2 id={`${formId}-budget`} className="task-form__title">{f.budgetSection}</h2>
          <dl className="task-money">
            <div className="task-money__figure">
              <dt>{t.money.allocated}</dt>
              <dd className="data-mono">{current?.allocatedBudget == null ? t.money.noBudget : money(current.allocatedBudget)}</dd>
            </div>
          </dl>
          <p className="task-concept__note">{t.concept.budgetFromConcept}</p>
        </section>
      ) : null}

      {budgetProblem ? (
        <p className="form-error" role="alert">
          {budgetProblem}
        </p>
      ) : null}
      {form.submitError && saveError ? (
        <p className="form-error" role="alert">
          {saveError}
        </p>
      ) : null}
      <div className="button-row button-row--end task-form__actions">
        <button type="button" className="button" onClick={onCancel} disabled={busy}>
          {t.cancel}
        </button>
        <button type="submit" form={formId} className="button button--primary" disabled={busy} aria-busy={busy}>
          {busy ? copy.pending : copy.submit}
        </button>
      </div>

      {liveSection && current ? (
        // After the form: the section saves each change at once, so the Save button above is not for it.
        <div className="task-form__section task-form__live">
          <TaskConceptSection at={at} task={current} actions={conceptActions} editable title={f.budgetSection} onTaskChange={changed} />
        </div>
      ) : null}
    </>
  )
}

/** Values kept as they were loaded: the Task section is read-only for this caller. */
const storedValues = z.object({
  color: z.string(),
  description: z.string(),
  name: z.string(),
  startAt: z.string(),
  dueAt: z.string(),
})

/** A field the caller may not change, or the description a linked Catalog concept gave the task. */
function ReadOnlyText({ label, text, long = false }: { label: string; text: string | null | undefined; long?: boolean }) {
  return (
    <div className="task-form__readonly">
      <p className="form-field__label">{label}</p>
      <p className={long ? 'task-form__readonly-text task-form__readonly-text--long' : 'task-form__readonly-text'}>{text || '—'}</p>
    </div>
  )
}
