import { useState } from 'react'
import { useRemoteData } from '../../components/data/useRemoteData'
import { SearchIcon } from '../../components/icons'
import { ConfirmDialog, Modal } from '../../components/modal'
import { Notice, SkeletonRows } from '../../components/page'
import { formatMessage, useLocale } from '../../i18n'
import { ApiError } from '../../lib/http'
import { listMembers, type Member } from '../members/membersApi'
import { roleLabel } from '../permissions'
import { Avatar } from '../profile/Avatar'
import '../profile/profile.css'
import { assignableMembers, filterCandidates } from './siteHelpers'
import { addSitePerson } from './siteSave'
import { accessErrorKind, type SiteAccess } from './sitesApi'

type AddMemberDialogProps = {
  organizationId: string
  siteId: string
  /** People already on the site; undefined while they load. */
  people: SiteAccess[] | undefined
  onAdded: (person: SiteAccess) => void
  onClose: () => void
}

/**
 * Company members not yet on the site, each added after a confirmation. Fed by `GET /members`,
 * which needs MANAGE_MEMBERS on the server. The confirmation replaces the list instead of
 * stacking on it, so Escape closes one dialog at a time.
 */
export function AddMemberDialog({ organizationId, siteId, people, onAdded, onClose }: AddMemberDialogProps) {
  const { messages: m } = useLocale()
  const t = m.sites.people
  const members = useRemoteData(`${organizationId}:members`, () => listMembers(organizationId))
  const [query, setQuery] = useState('')
  const [confirming, setConfirming] = useState<Member | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lastAdded, setLastAdded] = useState<string | null>(null)

  const nameOf = (person: { fullName: string | null }) => person.fullName || t.unnamed

  if (confirming) {
    const name = nameOf(confirming)
    return (
      <ConfirmDialog
        title={formatMessage(t.confirmTitle, { name })}
        body={t.confirmBody}
        confirmLabel={t.assign}
        pendingLabel={t.assigning}
        cancelLabel={t.cancel}
        confirmTone="primary"
        error={error}
        onConfirm={async () => {
          try {
            const person = await addSitePerson(organizationId, siteId, confirming.membershipId)
            onAdded(person)
            setLastAdded(formatMessage(t.added, { name: nameOf(person) }))
            setConfirming(null)
          } catch (failure) {
            setError(t.error[accessErrorKind(failure)])
          }
        }}
        onClose={() => setConfirming(null)}
      />
    )
  }

  function ask(member: Member) {
    setError(null)
    setLastAdded(null)
    setConfirming(member)
  }

  return (
    <Modal title={t.addTitle} description={t.addDescription} closeLabel={t.close} onClose={onClose}>
      <div className="add-member">
        {lastAdded ? <Notice tone="success">{lastAdded}</Notice> : null}
        <AddMemberBody
          members={members.data}
          status={members.status}
          error={members.error}
          people={people}
          query={query}
          onQuery={setQuery}
          onRetry={members.reload}
          onAsk={ask}
        />
      </div>
    </Modal>
  )
}

type AddMemberBodyProps = {
  members: Member[] | undefined
  status: string
  error: unknown
  people: SiteAccess[] | undefined
  query: string
  onQuery: (query: string) => void
  onRetry: () => void
  onAsk: (member: Member) => void
}

function AddMemberBody({ members, status, error, people, query, onQuery, onRetry, onAsk }: AddMemberBodyProps) {
  const { messages: m, locale } = useLocale()
  const t = m.sites.people

  if (!members || !people) {
    if (status !== 'error') return <SkeletonRows rows={4} avatar />
    if (error instanceof ApiError && error.status === 403) return <Notice>{t.membersForbidden}</Notice>
    return (
      <Notice tone="error" action={{ label: m.sites.load.retry, onClick: onRetry }}>
        {t.membersError}
      </Notice>
    )
  }

  const candidates = assignableMembers(members, people)
  if (candidates.length === 0) {
    return (
      <div className="empty-state">
        <p>{t.allAssigned}</p>
      </div>
    )
  }
  const shown = filterCandidates(candidates, query)

  return (
    <>
      <div className="add-member__search">
        <SearchIcon className="add-member__search-icon" aria-hidden="true" />
        <input
          type="search"
          className="form-field__control add-member__search-input"
          aria-label={t.search}
          placeholder={t.search}
          autoComplete="off"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
        />
      </div>
      {shown.length === 0 ? (
        <p className="add-member__note" role="status">
          {formatMessage(t.noMatches, { query: query.trim() })}
        </p>
      ) : (
        <ul className="add-member__list">
          {shown.map((member) => {
            const name = member.fullName || t.unnamed
            return (
              <li key={member.membershipId} className="add-member__row">
                <Avatar fullName={member.fullName} email={member.email} avatarUrl={member.avatarUrl} decorative />
                <span className="add-member__who">
                  <span className={member.fullName ? 'add-member__name' : 'add-member__name cell-muted'}>{name}</span>
                  <span className="add-member__email">{member.email}</span>
                </span>
                <span className="add-member__role">{roleLabel(member.role, locale)}</span>
                <button
                  type="button"
                  className="button button--small"
                  aria-label={formatMessage(t.addLabel, { name })}
                  onClick={() => onAsk(member)}
                >
                  {t.add}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </>
  )
}
