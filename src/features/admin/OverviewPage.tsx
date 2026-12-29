import { Link } from 'react-router'
import { useRemoteData } from '../../components/data/useRemoteData'
import '../../components/switcher/segmented-switch.css'
import { formatMessage, intlLocales, useLocale } from '../../i18n'
import { formatDay } from '../billing/billingRules'
import { AdminBarChart } from './AdminBarChart'
import { AdminBreakdown } from './AdminBreakdown'
import { getStats, type AdminStats } from './adminApi'
import { sharePercent } from './adminCharts'
import { monthLabels, pesos, weekLabels } from './adminFormat'
import { AdminData, AdminFacts, AdminHeader } from './AdminPieces'
import { oneOf } from './adminRules'
import { useAdminFilters } from './useAdminFilters'

const ranges = ['12', '26', '52'] as const

/** `/admin`: how Construx is doing, and which companies need something. */
export function OverviewPage() {
  const { messages: m } = useLocale()
  const t = m.admin.overview
  const [params, change] = useAdminFilters()
  const weeks = oneOf(params.get('weeks'), ranges, '12')
  const stats = useRemoteData(`admin:stats:${weeks}`, () => getStats(Number(weeks)))

  return (
    <div className="page">
      <AdminHeader title={t.title} description={t.description}>
        <div className="segmented-switch" role="group" aria-label={t.range}>
          {ranges.map((option) => (
            <button
              key={option}
              type="button"
              className={option === weeks ? 'is-active' : undefined}
              aria-pressed={option === weeks}
              onClick={() => change({ weeks: option === '12' ? null : option })}
            >
              {formatMessage(t.weeks, { count: option })}
            </button>
          ))}
        </div>
      </AdminHeader>
      <AdminData remote={stats}>{(data) => <Overview stats={data} />}</AdminData>
    </div>
  )
}

function Overview({ stats }: { stats: AdminStats }) {
  const { messages: m, locale } = useLocale()
  const t = m.admin.overview
  const number = new Intl.NumberFormat(intlLocales[locale])
  const compact = new Intl.NumberFormat(intlLocales[locale], { notation: 'compact' })
  const count = (value: number) => number.format(value)
  const { users, activeUsers, companies, licenses, pendingPayments, trials } = stats
  const converted = sharePercent(trials.paid, trials.ended)
  const weekly = (pick: (week: AdminStats['weeks'][number]) => number) =>
    stats.weeks.map((week) => ({ id: week.start, ...weekLabels(week.start, locale, m), value: pick(week) }))
  const statuses = ['TRIAL', 'ACTIVE', 'GRACE', 'READ_ONLY'] as const

  return (
    <>
      <AdminFacts
        facts={[
          {
            label: t.users,
            value: count(users.total),
            hint: formatMessage(t.usersHint, { count: count(users.newLast30Days) }),
          },
          {
            label: t.active,
            value: count(activeUsers.last7Days),
            hint: formatMessage(t.activeHint, { today: count(activeUsers.today), month: count(activeUsers.last30Days) }),
          },
          {
            label: t.paying,
            value: count(companies.paying),
            hint: formatMessage(t.payingHint, { total: count(companies.total) }),
          },
          { label: t.income, value: pesos(stats.monthlyIncome), hint: t.incomeHint },
          {
            label: t.pending,
            value: count(pendingPayments.count),
            hint: <Link to="/admin/payments?status=PENDING">{pesos(pendingPayments.amount)}</Link>,
          },
          {
            label: t.licenses,
            value: `${count(licenses.used)} / ${count(licenses.bought)}`,
            hint: t.licensesHint,
          },
          {
            label: t.conversion,
            value: converted === null ? '—' : `${converted}%`,
            hint: formatMessage(t.conversionHint, { paid: count(trials.paid), ended: count(trials.ended) }),
          },
          {
            label: t.unverified,
            value: count(users.unverified),
            hint: formatMessage(t.unverifiedHint, { disabled: count(users.disabled) }),
          },
        ]}
      />

      <AttentionList attention={stats.attention} />

      <div className="admin-grid">
        <AdminBarChart
          title={t.activeChart}
          description={t.activeChartHint}
          points={weekly((week) => week.activeUsers)}
          format={count}
          columns={[t.week, t.activeColumn]}
          empty={t.emptyChart}
        />
        <AdminBarChart
          title={t.incomeChart}
          description={t.incomeChartHint}
          points={stats.income.map(({ month, amount }) => ({ id: month, ...monthLabels(month, locale), value: amount }))}
          format={pesos}
          formatTick={(value) => `$${compact.format(value)}`}
          columns={[t.month, t.incomeColumn]}
          empty={t.emptyIncome}
        />
        <AdminBarChart
          title={t.newUsersChart}
          description={t.newUsersChartHint}
          points={weekly((week) => week.newUsers)}
          format={count}
          columns={[t.week, t.newUsersColumn]}
          empty={t.emptyChart}
        />
        <AdminBarChart
          title={t.newCompaniesChart}
          description={t.newCompaniesChartHint}
          points={weekly((week) => week.newCompanies)}
          format={count}
          columns={[t.week, t.newCompaniesColumn]}
          empty={t.emptyChart}
        />
        <AdminBreakdown
          title={t.statusChart}
          description={t.statusChartHint}
          rows={statuses.map((status) => ({
            id: status,
            label: m.billing.statuses[status],
            count: companies.byStatus[status] ?? 0,
            to: `/admin/companies?status=${status}`,
          }))}
          empty={m.admin.empty}
        />
        <AdminBreakdown
          title={t.businessChart}
          description={t.businessChartHint}
          rows={stats.businessTypes.map(({ type, count: people }) => ({
            id: type,
            label: t.businessTypes[type],
            count: people,
          }))}
          empty={t.emptyBusiness}
        />
      </div>
      {stats.undated > 0 ? (
        <p className="admin-empty">{formatMessage(t.undated, { count: count(stats.undated) })}</p>
      ) : null}
    </>
  )
}

const reasonTones = {
  PAYMENT_PENDING: 'accent',
  GRACE: 'danger',
  TRIAL_ENDING: 'warning',
  LICENSES_FULL: 'warning',
  INACTIVE: 'muted',
} as const

function AttentionList({ attention }: { attention: AdminStats['attention'] }) {
  const { messages: m, locale } = useLocale()
  const t = m.admin.overview
  return (
    <section className="admin-panel" aria-label={t.attention}>
      <header className="admin-panel__header">
        <h2>{t.attention}</h2>
        <p>{t.attentionHint}</p>
      </header>
      {attention.length === 0 ? (
        <p className="admin-empty">{t.attentionEmpty}</p>
      ) : (
        <ul className="admin-attention">
          {attention.map(({ reason, companyId, companyName, date }) => (
            <li key={`${reason}:${companyId}`}>
              <span className="badge" data-tone={reasonTones[reason]}>
                {t.reasons[reason]}
              </span>
              <Link className="table-link" to={`/admin/companies/${companyId}`}>
                {companyName}
              </Link>
              <span className="admin-attention__detail">
                {date
                  ? formatMessage(t.reasonDates[reason], { date: formatDay(date, locale) })
                  : reason === 'INACTIVE'
                    ? t.neverSeen
                    : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
