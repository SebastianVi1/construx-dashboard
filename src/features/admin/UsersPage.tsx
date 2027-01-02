import { Link } from 'react-router'
import { useRemoteData } from '../../components/data/useRemoteData'
import { FilterTabs } from '../../components/filter'
import { formatDateTime, useLocale } from '../../i18n'
import { accountStates, listUsers, type AdminUser } from './adminApi'
import { momentDay } from './adminFormat'
import { AccountBadge, AdminData, AdminHeader, AdminPager, AdminSearch } from './AdminPieces'
import { oneOf, pageIndex } from './adminRules'
import { useAdminFilters } from './useAdminFilters'

const filters = ['ALL', ...accountStates] as const

/** `/admin/users`: every account, last seen first. */
export function UsersPage() {
  const { messages: m } = useLocale()
  const t = m.admin.users
  const [params, change] = useAdminFilters()
  const query = params.get('query') ?? ''
  const filter = oneOf(params.get('status'), filters, 'ALL')
  const page = pageIndex(params.get('page'))
  const users = useRemoteData(`admin:users:${filter}:${page}:${query}`, () =>
    listUsers(query, filter === 'ALL' ? null : filter, page),
  )

  return (
    <div className="page page--wide">
      <AdminHeader title={t.title} description={t.description} />
      <div className="admin-toolbar">
        <AdminSearch label={t.search} value={query} onSearch={(text) => change({ query: text })} />
      </div>
      <AdminData remote={users}>
        {(data) => (
          <>
            <FilterTabs
              label={m.admin.status}
              options={filters.map((option) => ({
                value: option,
                label: option === 'ALL' ? m.admin.all : m.admin.states[option],
                count:
                  option === 'ALL'
                    ? Object.values(data.counts).reduce((sum, count) => sum + count, 0)
                    : (data.counts[option] ?? 0),
              }))}
              value={filter}
              onChange={(option) => change({ status: option === 'ALL' ? null : option })}
            />
            {data.items.length === 0 ? <p className="admin-empty">{m.admin.noMatches}</p> : <UserTable users={data.items} />}
            <AdminPager {...data} onPage={(next) => change({ page: next })} />
          </>
        )}
      </AdminData>
    </div>
  )
}

function UserTable({ users }: { users: AdminUser[] }) {
  const { messages: m, locale } = useLocale()
  const t = m.admin
  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">{t.person}</th>
            <th scope="col">{t.status}</th>
            <th scope="col">{t.companies.title}</th>
            <th scope="col">{t.created}</th>
            <th scope="col">{t.lastSeen}</th>
          </tr>
        </thead>
        <tbody>
          {users.map((user) => (
            <tr key={user.id}>
              <td>
                <span className="admin-stack">
                  <Link className="table-link" to={`/admin/users/${user.id}`}>
                    {user.fullName ?? user.email}
                  </Link>
                  {user.fullName ? <span className="cell-muted">{user.email}</span> : null}
                </span>
              </td>
              <td>
                <span className="admin-badges">
                  <AccountBadge state={user.state} />
                  {user.platformAdmin ? (
                    <span className="badge" data-tone="accent">
                      {t.users.platformAdmin}
                    </span>
                  ) : null}
                </span>
              </td>
              <td>
                {user.companies.length === 0 ? (
                  <span className="cell-muted">{t.none}</span>
                ) : (
                  <span className="admin-stack">
                    {user.companies.slice(0, 2).map((company) => (
                      <span key={company.id}>
                        {company.name} <span className="cell-muted">{company.role[locale]}</span>
                      </span>
                    ))}
                    {user.companies.length > 2 ? <span className="cell-muted">+{user.companies.length - 2}</span> : null}
                  </span>
                )}
              </td>
              <td>{user.createdAt ? momentDay(user.createdAt, locale) : '—'}</td>
              <td>{user.lastSeenAt ? formatDateTime(user.lastSeenAt, locale) : t.never}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
