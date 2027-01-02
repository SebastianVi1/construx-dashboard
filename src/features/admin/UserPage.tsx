import { useState } from 'react'
import { Link, useParams } from 'react-router'
import type { z } from 'zod'
import { useRemoteData } from '../../components/data/useRemoteData'
import { ConfirmDialog } from '../../components/modal'
import { BackLink, Notice } from '../../components/page'
import { formatDateTime, formatMessage, useLocale } from '../../i18n'
import { ActivityList } from './ActivityList'
import { changeAccount, getUser, type AccountAction, type AdminUser, type adminUserDetailSchema } from './adminApi'
import { momentDay } from './adminFormat'
import { AccountBadge, AdminData, AdminFacts, AdminHeader, CompanyBadge } from './AdminPieces'
import { accountErrorKind } from './adminRules'

type UserDetail = z.infer<typeof adminUserDetailSchema>

/** `/admin/users/:userId`: one account, and what can be done to it. */
export function UserPage() {
  const { userId = '' } = useParams()
  const { messages: m } = useLocale()
  const detail = useRemoteData(`admin:user:${userId}`, () => getUser(userId))
  return (
    <div className="page">
      <BackLink to="/admin/users">{m.admin.users.title}</BackLink>
      <AdminData key={userId} remote={detail}>
        {(data) => <User detail={data} onChange={detail.reload} />}
      </AdminData>
    </div>
  )
}

function User({ detail, onChange }: { detail: UserDetail; onChange: () => void }) {
  const { messages: m, locale } = useLocale()
  const t = m.admin.userDetail
  const { user, signIn } = detail
  const methods = [
    signIn.password ? t.password : null,
    signIn.google ? 'Google' : null,
  ].filter((method) => method !== null)

  return (
    <>
      <AdminHeader title={user.fullName ?? user.email} description={user.email} />
      <AdminFacts
        facts={[
          { label: m.admin.status, value: <AccountBadge state={user.state} /> },
          {
            label: m.admin.lastSeen,
            value: user.lastSeenAt ? momentDay(user.lastSeenAt, locale) : m.admin.never,
            hint: user.lastSeenAt ? formatDateTime(user.lastSeenAt, locale) : null,
          },
          {
            label: m.admin.created,
            value: user.createdAt ? momentDay(user.createdAt, locale) : '—',
            hint: user.createdAt ? null : m.admin.unknownDate,
          },
          { label: t.signIn, value: methods.join(', ') || '—', hint: signIn.whatsApp ? t.whatsApp : t.noWhatsApp },
          { label: t.sessions, value: detail.openSessions },
        ]}
      />

      <section className="page-section">
        <div className="page-section__header">
          <h2>{t.actions}</h2>
        </div>
        {user.platformAdmin ? <Notice>{t.protected}</Notice> : <UserActions detail={detail} onChange={onChange} />}
      </section>

      <section className="page-section">
        <div className="page-section__header">
          <h2>{m.admin.companies.title}</h2>
        </div>
        {user.companies.length === 0 ? (
          <p className="admin-empty">{t.noCompanies}</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table data-table--compact">
              <thead>
                <tr>
                  <th scope="col">{m.admin.company}</th>
                  <th scope="col">{m.admin.role}</th>
                  <th scope="col">{m.admin.companyDetail.membership}</th>
                </tr>
              </thead>
              <tbody>
                {user.companies.map((company) => (
                  <tr key={company.id}>
                    <td>
                      <span className="admin-badges">
                        <Link className="table-link" to={`/admin/companies/${company.id}`}>
                          {company.name}
                        </Link>
                        {company.deleted ? <CompanyBadge company={{ deleted: true, status: 'READ_ONLY' }} /> : null}
                      </span>
                    </td>
                    <td>{company.role[locale]}</td>
                    <td>{m.admin.memberships[company.status]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="page-section">
        <div className="page-section__header">
          <h2>{m.admin.activity.title}</h2>
        </div>
        <ActivityList activity={detail.activity} withSubject={false} />
      </section>
    </>
  )
}

/** The actions that make sense for the account's state. */
function actionsFor(user: AdminUser, openSessions: number): AccountAction[] {
  if (user.state === 'DISABLED') return ['enable']
  return [
    ...(user.state === 'UNVERIFIED' ? (['resend-verification'] as const) : []),
    ...(openSessions > 0 ? (['sign-out'] as const) : []),
    'disable',
  ]
}

function UserActions({ detail: { user, openSessions }, onChange }: { detail: UserDetail; onChange: () => void }) {
  const { messages: m } = useLocale()
  const t = m.admin.userDetail
  const [chosen, setChosen] = useState<AccountAction | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<AccountAction | null>(null)
  const owned = user.companies.filter((company) => company.owner && !company.deleted).map((company) => company.name)

  async function run(action: AccountAction) {
    setError(null)
    try {
      await changeAccount(user.id, action)
    } catch (failure) {
      setError(t.errors[accountErrorKind(failure)])
      return
    }
    setChosen(null)
    setDone(action)
    onChange()
  }

  return (
    <>
      {done ? <Notice tone="success">{t.confirm[done].done}</Notice> : null}
      <div className="button-row">
        {actionsFor(user, openSessions).map((action) => (
          <button
            key={action}
            type="button"
            className={`button button--small${action === 'disable' ? ' button--danger' : ''}`}
            onClick={() => {
              setError(null)
              setDone(null)
              setChosen(action)
            }}
          >
            {t.confirm[action].label}
          </button>
        ))}
      </div>
      {chosen ? (
        <ConfirmDialog
          title={formatMessage(t.confirm[chosen].title, { user: user.fullName ?? user.email })}
          body={t.confirm[chosen].body}
          confirmLabel={t.confirm[chosen].label}
          pendingLabel={t.working}
          cancelLabel={m.admin.cancel}
          confirmTone={chosen === 'disable' || chosen === 'sign-out' ? 'danger' : 'primary'}
          error={error}
          onConfirm={() => run(chosen)}
          onClose={() => setChosen(null)}
        >
          {chosen === 'disable' && owned.length > 0 ? (
            <Notice tone="error">{formatMessage(t.ownsCompany, { companies: owned.join(', ') })}</Notice>
          ) : null}
        </ConfirmDialog>
      ) : null}
    </>
  )
}
