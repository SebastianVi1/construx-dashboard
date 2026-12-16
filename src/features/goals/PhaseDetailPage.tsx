import { useParams } from 'react-router'
import { useRemoteData } from '../../components/data/useRemoteData'
import { BackLink, Notice } from '../../components/page'
import { intlLocales, useLocale } from '../../i18n'
import { useCurrentOrganization } from '../organizations/organizations-context'
import { usePermissions } from '../permissions'
import { listSiteAccess } from '../sites/sitesApi'
import { PhaseTasks } from '../tasks/PhaseTasks'
import { useSavedTask } from '../tasks/useSavedTask'
import { dueText, isOverdue } from './dueAt'
import { listGoals } from './goalsApi'
import '../sites/sites.css'
import './goals.css'

/** The phase's tasks refresh themselves; nothing on this page shows a number that a task change moves. */
const ignoreChange = () => {}

/** One phase: its dates and its tree of subpartidas and conceptos (ADR 0012), opened from the phase's name. */
export function PhaseDetailPage() {
  const { siteId, goalId } = useParams()
  const organization = useCurrentOrganization()
  if (!siteId || !goalId) return null
  return (
    <PhaseDetail
      key={`${organization.id}:${siteId}:${goalId}`}
      organizationId={organization.id}
      siteId={siteId}
      goalId={goalId}
    />
  )
}

function PhaseDetail({ organizationId, siteId, goalId }: { organizationId: string; siteId: string; goalId: string }) {
  const { messages: m, locale } = useLocale()
  const t = m.goals.detail
  const { access, can } = usePermissions()
  // Read here, once per visit: the task page came back with the task it saved.
  const savedTask = useSavedTask()
  const people = useRemoteData(`${organizationId}:${siteId}:access`, () => listSiteAccess(organizationId, siteId))
  const goals = useRemoteData(`${organizationId}:${siteId}:goals`, () => listGoals(organizationId, siteId))
  const myMembershipId = access?.membershipId ?? null
  const onSite = people.data ? people.data.some((person) => person.membershipId === myMembershipId) : undefined
  const canView = can('VIEW_GOAL', siteId, { onSite })
  const canViewTasks = can('VIEW_ACTIVITY', siteId, { onSite })
  const goal = goals.data?.find((item) => item.id === goalId)
  const phasesPath = `/sites/${encodeURIComponent(siteId)}/phases`
  const intl = intlLocales[locale]

  let body
  if (people.status === 'error' || goals.status === 'error') {
    body = <Notice tone="error" action={{ label: t.retry, onClick: goals.reload }}>{t.loadError}</Notice>
  } else if (!people.data || !goals.data) {
    body = <p className="phase-detail__loading">{t.loading}</p>
  } else if (!canView || !goal) {
    body = <Notice tone="error">{t.notFound}</Notice>
  } else {
    body = (
      <>
        <header className="site-sheet">
          <div className="page-header">
            <div className="page-header__text">
              <h1>{goal.name}</h1>
            </div>
          </div>
          <dl className="site-sheet__facts">
            <div>
              <dt>{t.start}</dt>
              <dd className="data-mono">{dueText(goal.startAt, intl)}</dd>
            </div>
            <div>
              <dt>{t.due}</dt>
              <dd
                className="data-mono"
                data-late={!goal.completed && isOverdue(goal.dueAt, new Date()) ? '' : undefined}
              >
                {dueText(goal.dueAt, intl)}
              </dd>
            </div>
          </dl>
        </header>
        <section className="phase-detail__tasks" aria-labelledby="phase-detail-tasks">
          <h2 id="phase-detail-tasks">{t.tasksHeading}</h2>
          {canViewTasks ? (
            <PhaseTasks
              organizationId={organizationId}
              siteId={siteId}
              goal={goal}
              filter={{}}
              onSite={onSite}
              onChanged={ignoreChange}
              defaultView="tree"
              savedTask={savedTask}
            />
          ) : (
            <Notice>{t.noTasks}</Notice>
          )}
        </section>
      </>
    )
  }

  return (
    <div className="page phase-detail">
      <BackLink to={phasesPath}>{t.back}</BackLink>
      {body}
    </div>
  )
}
