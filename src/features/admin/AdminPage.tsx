import { useEffect } from 'react'
import { useRemoteData } from '../../components/data/useRemoteData'
import { BackLink, Notice, SkeletonList } from '../../components/page'
import { formatMoney } from '../../currency/money'
import { formatMessage, LocaleSwitcher, useLocale } from '../../i18n'
import { intlLocales } from '../../i18n/locale'
import { useAuth } from '../auth/auth-context'
import { NotFoundPage } from '../auth/NotFoundPage'
import { formatDay } from '../billing/billingRules'
import { listCompanies, type AdminCompany } from './adminApi'
import { seesAdmin } from './adminRules'
import { ChangeDates, ResolveRequest } from './CompanyActions'
import './admin.css'

/** `/admin`: the Platform admin's customers. For anyone else the page does not exist. */
export function AdminPage() {
  const { user } = useAuth()
  return seesAdmin(user) ? <Companies /> : <NotFoundPage />
}

function Companies() {
  const { messages: m } = useLocale()
  const t = m.admin
  const companies = useRemoteData('admin:companies', listCompanies)

  useEffect(() => {
    document.title = `${t.title} | Construx`
  }, [t.title])

  return (
    <main className="page page--wide">
      <div className="admin-bar">
        <BackLink to="/">{t.back}</BackLink>
        <LocaleSwitcher />
      </div>
      <header className="page-header">
        <div className="page-header__text">
          <h1>{t.title}</h1>
          <p>{t.description}</p>
        </div>
      </header>

      {companies.status === 'error' ? (
        <Notice tone="error" action={{ label: m.workspace.retry, onClick: companies.reload }}>
          {t.error}
        </Notice>
      ) : companies.data ? (
        <>
          <dl className="admin-totals">
            <div>
              <dt>{t.payingCompanies}</dt>
              <dd className="data-mono">{companies.data.payingCompanies}</dd>
            </div>
            <div>
              <dt>{t.monthlyIncome}</dt>
              <dd className="data-mono">{`${formatMoney(companies.data.monthlyIncome, 'MXN', null)} MXN`}</dd>
            </div>
          </dl>
          <CompanyTable companies={companies.data.companies} onChange={companies.reload} />
        </>
      ) : (
        <SkeletonList />
      )}
    </main>
  )
}

function CompanyTable({ companies, onChange }: { companies: AdminCompany[]; onChange: () => void }) {
  const { messages: m, locale } = useLocale()
  const t = m.admin
  if (companies.length === 0) return <p className="admin-empty">{t.empty}</p>
  const day = (value: string | null) => (value ? formatDay(value, locale) : '—')
  const moment = new Intl.DateTimeFormat(intlLocales[locale], { dateStyle: 'medium' })

  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            <th scope="col">{t.company}</th>
            <th scope="col">{t.owner}</th>
            <th scope="col">{t.status}</th>
            <th scope="col">{t.licenses}</th>
            <th scope="col">{t.trialEnds}</th>
            <th scope="col">{t.paidUntil}</th>
            <th scope="col">{t.pending}</th>
            <th scope="col">{t.dates}</th>
          </tr>
        </thead>
        <tbody>
          {companies.map((company) => {
            const request = company.pendingRequest
            const summary = request
              ? formatMessage(t.request, {
                  type: t.types[request.type],
                  licenses: String(request.licenses),
                  // The transfer is in pesos, so this never follows the currency switcher.
                  amount: formatMoney(request.amount, 'MXN', null),
                })
              : ''
            return (
              <tr key={company.id}>
                <td>
                  {company.name} {company.deleted ? <span className="badge">{t.deleted}</span> : null}
                </td>
                <td>
                  <span className="admin-stack">
                    {company.ownerName ? <span>{company.ownerName}</span> : null}
                    <span className="cell-muted">{company.ownerEmail}</span>
                  </span>
                </td>
                <td>{m.billing.statuses[company.status]}</td>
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
                <td>
                  {request ? (
                    <span className="admin-stack">
                      <span>{summary}</span>
                      <span className="cell-muted">
                        {formatMessage(t.requestDetail, {
                          reference: request.reference,
                          date: moment.format(new Date(request.requestedAt)),
                        })}
                      </span>
                      <ResolveRequest company={company} request={request} summary={summary} onChange={onChange} />
                    </span>
                  ) : (
                    <span className="cell-muted">{t.none}</span>
                  )}
                </td>
                <td>
                  <ChangeDates company={company} onChange={onChange} />
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
