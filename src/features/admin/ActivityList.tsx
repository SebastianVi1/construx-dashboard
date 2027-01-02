import { Link } from 'react-router'
import { formatDateTime, formatMessage, useLocale } from '../../i18n'
import type { AdminActivity } from './adminApi'
import { actionText, changeText } from './adminFormat'
import { activityChanges } from './adminRules'

/** What Platform admins did, newest first. `withSubject` names the company or account each entry is about. */
export function ActivityList({ activity, withSubject = true }: { activity: AdminActivity[]; withSubject?: boolean }) {
  const { messages: m, locale } = useLocale()
  const t = m.admin.activity
  if (activity.length === 0) return <p className="admin-empty">{t.empty}</p>

  return (
    <ol className="admin-activity">
      {activity.map((entry) => {
        const changes = activityChanges(entry)
        return (
          <li key={entry.id}>
            <div>
              <strong>{actionText(entry, m)}</strong>{' '}
              {!withSubject ? null : entry.companyId ? (
                <Link className="table-link" to={`/admin/companies/${entry.companyId}`}>
                  {entry.companyName}
                </Link>
              ) : entry.userId ? (
                <Link className="table-link" to={`/admin/users/${entry.userId}`}>
                  {entry.userEmail}
                </Link>
              ) : null}
            </div>
            {changes.length > 0 ? (
              <p>{changes.map((change) => changeText(change, locale, m)).join(' · ')}</p>
            ) : null}
            <p className="admin-activity__by">
              {formatMessage(t.by, { actor: entry.actor, date: formatDateTime(entry.occurredAt, locale) })}
            </p>
          </li>
        )
      })}
    </ol>
  )
}
