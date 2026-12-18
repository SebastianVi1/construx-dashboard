import { TaskDetailSkeleton } from './TaskSkeletons'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { useRemoteData } from '../../components/data/useRemoteData'
import { BackLink, Notice } from '../../components/page'
import { formatMessage, intlLocales, useLocale } from '../../i18n'
import { dueText, isOverdue } from '../goals/dueAt'
import { useCurrentOrganization } from '../organizations/organizations-context'
import { usePermissions } from '../permissions'
import { Avatar } from '../profile/Avatar'
import '../profile/profile.css'
import { AwaitingPriceBadge, TaskMoveButtons, TaskRoleBadge } from './TaskBits'
import { TaskConceptSection } from './TaskConceptSection'
import { taskConceptActions } from './taskConceptRules'
import { editTaskPath, newTaskPath } from './taskFormRoute'
import { TaskProgress } from './TaskProgress'
import { TaskSpending } from './TaskSpending'
import { taskMoneyActions } from './taskMoney'
import { taskActions } from './taskRules'
import { getTask, taskErrorKind, taskStatuses, type PhaseRef } from './tasksApi'
import { sortTeam } from './teamRules'
import { useSavedTask } from './useSavedTask'
import { useTaskMove } from './useTaskMove'
import '../sites/sites.css'
import './tasks.css'

export function TaskDetailPage() {
  const { siteId, goalId, taskId } = useParams()
  const organization = useCurrentOrganization()
  if (!siteId || !goalId || !taskId) return null
  return <TaskDetail key={`${organization.id}:${siteId}:${goalId}:${taskId}`}
    at={{ organizationId: organization.id, siteId, goalId }} taskId={taskId} />
}

function TaskDetail({ at, taskId }: { at: PhaseRef; taskId: string }) {
  const { messages: m, locale } = useLocale()
  const t = m.tasks
  const { access } = usePermissions()
  const navigate = useNavigate()
  const location = useLocation()
  // The task page came back here after a save; read once per visit.
  const savedTask = useSavedTask()
  const data = useRemoteData(`${at.organizationId}:${taskId}`, () => getTask(at, taskId))
  const task = data.data
  const actions = task ? taskActions(access, task, {}) : null
  const concept = task ? taskConceptActions(access, task) : null
  // Finance edits a concept without MANAGE_ACTIVITY, so the edit page also opens for concept writers.
  const canOpenEdit = Boolean(actions && (actions.edit || actions.reassign || concept?.edit))
  // Where the tree would offer it: a task with a concept cannot take tasks inside it (TASK_HAS_CONCEPT).
  const canAddInside = Boolean(actions?.addInside && task && !task.hasConcept)
  const here = location.pathname + location.search
  // Bumped by a recorded expense, so the concept section reads its figures again.
  const [conceptVersion, setConceptVersion] = useState(0)
  const moves = useTaskMove((updated) => data.update(() => updated))
  useEffect(() => { document.title = `${task?.name ?? t.detail.loading} | Construx` }, [task?.name, t.detail.loading])
  const phasePath = `/sites/${encodeURIComponent(at.siteId)}/phases`
  const sitePath = `/sites/${encodeURIComponent(at.siteId)}`
  const canViewMoney = task ? taskMoneyActions(access, task).view : false
  const late = task ? task.status !== 'DONE' && isOverdue(task.dueAt, new Date()) : false
  const statusIndex = task ? taskStatuses.indexOf(task.status) : 0

  return <div className="page">
    <BackLink to={phasePath}>{t.detail.back}</BackLink>
    {data.status === 'error' ? <Notice tone="error" action={{ label: t.retry, onClick: data.reload }}>
      {taskErrorKind(data.error) === 'notFound' ? t.detail.notFound : t.detail.loadError}
    </Notice> : !task || !actions ? <TaskDetailSkeleton /> : <>
      <header className="task-sheet site-sheet" data-status={task.status}>
        <div className="task-sheet__top">
          <nav className="task-sheet__crumbs" aria-label={t.detail.context}>
            <Link to={sitePath}>{task.projectName ?? at.siteId}</Link>
            <span aria-hidden="true">/</span>
            <Link to={phasePath}>{task.goalName ?? at.goalId}</Link>
          </nav>
        </div>
        <div className="task-sheet__heading">
          <h1>{task.name}</h1>
          {late ? <span className="badge" data-tone="danger">{t.overdue}</span> : null}
          {task.conceptAwaitingPrice ? <AwaitingPriceBadge label={m.selection.awaitingPriceTag} /> : null}
          <div className="button-row task-sheet__actions">
            {canOpenEdit ? <button type="button" className="button" disabled={moves.busyId !== null} onClick={() => navigate(editTaskPath(task, here))}>{t.edit}</button> : null}
            {canAddInside ? <button type="button" className="button" disabled={moves.busyId !== null}
              aria-label={formatMessage(t.addInsideLabel, { name: task.name })}
              onClick={() => navigate(newTaskPath(at.siteId, at.goalId, { parentId: task.id, returnTo: here }))}>{t.addInside}</button> : null}
            <TaskMoveButtons task={task} actions={actions} busy={moves.busyId !== null} disabled={moves.busyId !== null} onMove={(kind) => void moves.move(at, task, kind)} />
          </div>
        </div>
        {task.description ? <p className="task-sheet__brief">{task.description}</p> : null}
        <ol className="task-track" aria-label={t.detail.trackLabel}>
          {taskStatuses.map((status, index) => {
            const state = index < statusIndex ? 'done' : index === statusIndex ? 'current' : 'todo'
            return <li key={status} className="task-track__step" data-state={state} data-status={status}
              aria-current={state === 'current' ? 'step' : undefined}>{t.status[status]}</li>
          })}
        </ol>
        <dl className="site-sheet__facts task-sheet__facts">
          <div><dt>{t.detail.startAt}</dt><dd className="data-mono">{dueText(task.startAt, intlLocales[locale])}</dd></div>
          <div><dt>{t.detail.dueAt}</dt><dd className="data-mono" data-late={late ? true : undefined}>{dueText(task.dueAt, intlLocales[locale])}</dd></div>
          <div><dt>{t.detail.completedAt}</dt><dd className="data-mono">{task.completedAt ? dueText(task.completedAt, intlLocales[locale]) : '—'}</dd></div>
          {task.color ? <div><dt>{m.gantt.barColor}</dt><dd className="task-sheet__color">
            <span className="task-sheet__swatch" style={{ background: task.color }} aria-hidden="true" />
            <span className="data-mono">{task.color}</span>
          </dd></div> : null}
        </dl>
      </header>
      {moves.outcome?.kind === 'error' ? <Notice tone="error">{t.error[moves.outcome.error]}</Notice> : savedTask ? <Notice tone="success">
        {savedTask.created ? formatMessage(t.created, { name: savedTask.name }) : t.saved}
      </Notice> : null}
      <div className="task-detail__body">
        <div className="task-detail__main">
          <TaskProgress key={`${task.id}:${access?.membershipId}`} at={at} taskId={task.id} canWrite={actions.note} viewer={access?.membershipId} />
          {concept?.view && task.hasConcept ? <TaskConceptSection key={`${task.id}:${access?.membershipId}`} at={at} task={task} actions={concept} editable={false} reloadKey={conceptVersion} /> : null}
          {canViewMoney ? <TaskSpending key={`${task.id}:${access?.membershipId}:${JSON.stringify(task.assignees)}`} at={at} task={task} access={access} onChanged={() => setConceptVersion((version) => version + 1)} /> : null}
        </div>
        <aside className="task-detail__aside" aria-labelledby="task-team-title">
          <section className="page-section">
            <div className="page-section__header">
              <div><h2 id="task-team-title">{t.team.title}</h2><p>{t.team.description}</p></div>
            </div>
            <ul className="task-crew__list">{sortTeam(task.assignees).map((person) => <li className="task-crew__person" key={person.accessId}>
              <Avatar fullName={person.fullName} avatarUrl={person.avatarUrl} decorative />
              <span className="task-crew__name">
                {person.fullName || t.unnamed}
                {person.membershipId === access?.membershipId ? <span className="person-you">{t.you}</span> : null}
              </span>
              <TaskRoleBadge role={person.taskRole} />
            </li>)}</ul>
          </section>
        </aside>
      </div>
    </>}
  </div>
}
