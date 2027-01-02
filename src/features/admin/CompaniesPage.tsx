import { Link } from 'react-router'
import { useRemoteData } from '../../components/data/useRemoteData'
import { FilterTabs } from '../../components/filter'
import { formatMessage, useLocale } from '../../i18n'
import { formatDay } from '../billing/billingRules'
import { listCompanies, type AdminCompany } from './adminApi'
import { AdminData, AdminHeader, AdminSearch, CompanyBadge } from './AdminPieces'
import {
  companyFilters,
  matchesFilter,
  matchesSearch,
  oneOf,
  parseSort,
  sortCompanies,
  type CompanyFilter,
  type CompanySort,
} from './adminRules'
import { downloadCsv } from './csv'
import { useAdminFilters } from './useAdminFilters'

/** `/admin/companies`: every customer. */
export function CompaniesPage() {
  const { messages: m } = useLocale()
  const t = m.admin.companies
  const companies = useRemoteData('admin:companies', listCompanies)

  return (
    <div className="page page--wide">
      <AdminHeader title={t.title} description={t.description} />
      <AdminData remote={companies}>{(data) => <Companies companies={data.companies} />}</AdminData>
    </div>
  )
}

function Companies({ companies }: { companies: AdminCompany[] }) {
  const { messages: m } = useLocale()
  const t = m.admin.companies
  const [params, change] = useAdminFilters()
  const search = params.get('query') ?? ''
  const filter = oneOf(params.get('status'), companyFilters, 'ALL')
  const sort = parseSort(params.get('sort'))
  const found = companies.filter((company) => matchesSearch(company, search))
  const rows = sortCompanies(
    found.filter((company) => matchesFilter(company, filter)),
    sort,
  )
  const label = (option: CompanyFilter) =>
    option === 'ALL' ? t.all : option === 'DELETED' ? t.deletedFilter : m.billing.statuses[option]

  const exportRows = () =>
    downloadCsv('construx-companies.csv', [
      [m.admin.company, t.ownerName, t.ownerEmail, m.admin.status, t.used, t.bought, m.admin.trialEnds, m.admin.paidUntil],
      ...rows.map((company) => [
        company.name,
        company.ownerName,
        company.ownerEmail,
        company.deleted ? m.admin.deleted : m.billing.statuses[company.status],
        company.licensesUsed,
        company.licenses,
        company.trialEndsOn,
        company.paidUntil,
      ]),
    ])

  return (
    <>
      <div className="admin-toolbar">
        <AdminSearch label={t.search} value={search} onSearch={(query) => change({ query })} />
        <button type="button" className="button button--small" disabled={rows.length === 0} onClick={exportRows}>
          {m.admin.export}
        </button>
      </div>
      <FilterTabs
        label={m.admin.status}
        options={companyFilters.map((option) => ({
          value: option,
          label: label(option),
          count: found.filter((company) => matchesFilter(company, option)).length,
        }))}
        value={filter}
        onChange={(status) => change({ status: status === 'ALL' ? null : status })}
      />
      {rows.length === 0 ? (
        <p className="admin-empty">{companies.length === 0 ? m.admin.empty : m.admin.noMatches}</p>
      ) : (
        <CompanyTable companies={rows} sort={sort} onSort={(value) => change({ sort: value })} />
      )}
    </>
  )
}

type CompanyTableProps = { companies: AdminCompany[]; sort: CompanySort; onSort: (sort: string | null) => void }

function CompanyTable({ companies, sort, onSort }: CompanyTableProps) {
  const { messages: m, locale } = useLocale()
  const t = m.admin
  const day = (value: string | null) => (value ? formatDay(value, locale) : '—')

  const sortable = (by: CompanySort['by'], label: string) => {
    const active = sort.by === by
    return (
      <th scope="col" aria-sort={active ? (sort.descending ? 'descending' : 'ascending') : undefined}>
        <button type="button" className="admin-sort" onClick={() => onSort(active && !sort.descending ? `-${by}` : by)}>
          {label}
          <span aria-hidden="true">{active ? (sort.descending ? '↓' : '↑') : ''}</span>
        </button>
      </th>
    )
  }

  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            {sortable('name', t.company)}
            <th scope="col">{t.owner}</th>
            <th scope="col">{t.status}</th>
            {sortable('licensesUsed', t.licenses)}
            {sortable('trialEndsOn', t.trialEnds)}
            {sortable('paidUntil', t.paidUntil)}
          </tr>
        </thead>
        <tbody>
          {companies.map((company) => (
            <tr key={company.id}>
              <td>
                <Link className="table-link" to={`/admin/companies/${company.id}`}>
                  {company.name}
                </Link>
              </td>
              <td>
                <span className="admin-stack">
                  {company.ownerName ? <span>{company.ownerName}</span> : null}
                  <span className="cell-muted">{company.ownerEmail}</span>
                </span>
              </td>
              <td>
                <span className="admin-badges">
                  <CompanyBadge company={company} />
                  {company.pendingRequest ? (
                    <Link className="badge admin-badge-link" data-tone="warning" to="/admin/payments?status=PENDING">
                      {t.companies.paymentPending}
                    </Link>
                  ) : null}
                </span>
              </td>
              <td className="data-mono">
                {company.licensesUsed} / {company.licenses}
                {company.upcomingLicenses !== null ? (
                  <span className="cell-muted">
                    {' '}
                    {formatMessage(t.upcomingLicenses, {
                      licenses: String(company.upcomingLicenses),
                      date: day(company.upcomingFrom),
                    })}
                  </span>
                ) : null}
              </td>
              <td>{day(company.trialEndsOn)}</td>
              <td>{day(company.paidUntil)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
