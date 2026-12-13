import { useId, useState } from 'react'
import type { RemoteData } from '../../components/data/useRemoteData'
import { SkeletonTable, Notice } from '../../components/page'
import { formatMessage, useLocale } from '../../i18n'
import { roleLabel } from '../permissions'
import { Avatar } from '../profile/Avatar'
import '../profile/profile.css'
import { AddMemberDialog } from './AddMemberDialog'
import { LaborRateDrawer, RateCell } from './LaborRateDrawer'
import { accessErrorKind, removeFromSite, type AccessErrorKind, type SiteAccess } from './sitesApi'

type SitePeopleProps = {
  organizationId: string
  siteId: string
  people: RemoteData<SiteAccess[]>
  canManage: boolean
  /** VIEW_BUDGET or MANAGE_PROJECT on the site: show the Labor rate column and drawer. */
  canSeeRates: boolean
  myMembershipId: string | null
}

/** People on a site: list for everyone who can view it; add and remove with MANAGE_PROJECT. */
export function SitePeople({ organizationId, siteId, people, canManage, canSeeRates, myMembershipId }: SitePeopleProps) {
  const { messages: m, locale } = useLocale()
  const t = m.sites.people
  const headingId = useId()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [errorKind, setErrorKind] = useState<AccessErrorKind | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [filterRole, setFilterRole] = useState('')
  const [rateOf, setRateOf] = useState<SiteAccess | null>(null)
  const [adding, setAdding] = useState(false)

  const nameOf = (person: { fullName: string | null }) => person.fullName || t.unnamed

  async function remove(person: SiteAccess) {
    setBusyId(person.accessId)
    setErrorKind(null)
    setDone(null)
    try {
      await removeFromSite(organizationId, siteId, person.accessId)
      people.update((list) => list.filter((item) => item.accessId !== person.accessId))
      setDone(formatMessage(t.removed, { name: nameOf(person) }))
    } catch (error) {
      setErrorKind(accessErrorKind(error))
    } finally {
      setBusyId(null)
    }
  }

  function added(person: SiteAccess) {
    people.update((list) => [...list.filter((item) => item.accessId !== person.accessId), person])
    setErrorKind(null)
    setDone(formatMessage(t.added, { name: nameOf(person) }))
  }

  return (
    <section className="page-section" aria-labelledby={headingId}>
      <div className="page-section__header">
        <div>
          <h2 id={headingId}>{t.title}</h2>
          <p>{t.description}</p>
        </div>
        {canManage ? (
          <button
            type="button"
            className="button button--primary"
            onClick={() => {
              setErrorKind(null)
              setDone(null)
              setAdding(true)
            }}
          >
            {t.addMember}
          </button>
        ) : null}
      </div>

      {errorKind ? <Notice tone="error">{t.error[errorKind]}</Notice> : done ? <Notice tone="success">{done}</Notice> : null}

      {people.data ? (
        people.data.length > 0 ? (
          <>
            {people.data.length > 1 ? (
              <div className="site-people-filter">
                <span className="filter-select">
                  <select
                    value={filterRole}
                    onChange={(e) => setFilterRole(e.target.value)}
                    aria-label={t.filterRole}
                  >
                    <option value="">{t.filterAll}</option>
                    {Array.from(new Map(people.data.map((p) => [p.role.code, p.role])).values()).map((role) => (
                      <option key={role.code} value={role.code}>
                        {roleLabel(role, locale)}
                      </option>
                    ))}
                  </select>
                </span>
              </div>
            ) : null}
          <div className="table-scroll">
            <table className="data-table data-table--compact">
              <thead>
                <tr>
                  <th scope="col">{t.column.name}</th>
                  <th scope="col">{t.column.role}</th>
                  {canSeeRates ? <th scope="col">{t.rate.column}</th> : null}
                  {canManage ? (
                    <th scope="col" className="cell-actions">
                      {t.column.actions}
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {people.data.filter((p) => !filterRole || p.role.code === filterRole).map((person) => (
                  <tr key={person.accessId}>
                    <td>
                      <span className="person-cell">
                        <Avatar fullName={person.fullName} avatarUrl={person.avatarUrl} decorative />
                        <span className={person.fullName ? undefined : 'cell-muted'}>{nameOf(person)}</span>
                        {person.membershipId === myMembershipId ? <span className="person-you">{t.you}</span> : null}
                      </span>
                    </td>
                    <td>{roleLabel(person.role, locale)}</td>
                    {canSeeRates ? (
                      <td>
                        <button
                          type="button"
                          className="table-link"
                          aria-label={formatMessage(t.rate.open, { name: nameOf(person) })}
                          onClick={() => setRateOf(person)}
                        >
                          <RateCell rate={person.laborRate} />
                        </button>
                      </td>
                    ) : null}
                    {canManage ? (
                      <td className="cell-actions">
                        <button
                          type="button"
                          className="button button--small button--danger"
                          disabled={busyId !== null}
                          aria-label={formatMessage(t.removeLabel, { name: nameOf(person) })}
                          onClick={() => void remove(person)}
                          aria-busy={busyId === person.accessId}
                        >
                          {busyId === person.accessId ? t.removing : t.remove}
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        ) : (
          <div className="empty-state">
            <p>{t.empty}</p>
          </div>
        )
      ) : people.status === 'error' ? (
        <Notice tone="error" action={{ label: m.sites.load.retry, onClick: people.reload }}>
          {t.loadError}
        </Notice>
      ) : (
        <SkeletonTable columns={2 + (canManage ? 1 : 0) + (canSeeRates ? 1 : 0)} compact />
      )}

      {rateOf ? (
        <LaborRateDrawer
          organizationId={organizationId}
          siteId={siteId}
          person={rateOf}
          canManage={canManage}
          onSaved={(next) => people.update((list) => list.map((item) => (item.accessId === next.accessId ? next : item)))}
          onClose={() => setRateOf(null)}
        />
      ) : null}

      {adding ? (
        <AddMemberDialog
          organizationId={organizationId}
          siteId={siteId}
          people={people.data}
          onAdded={added}
          onClose={() => setAdding(false)}
        />
      ) : null}
    </section>
  )
}
