import { Link, useParams } from 'react-router'
import type { z } from 'zod'
import { useRemoteData } from '../../components/data/useRemoteData'
import { BackLink } from '../../components/page'
import { formatDateTime, formatMessage, useLocale } from '../../i18n'
import { formatDay } from '../billing/billingRules'
import { ActivityList } from './ActivityList'
import { getCompany, type adminCompanyDetailSchema } from './adminApi'
import { momentDay } from './adminFormat'
import { AccountBadge, AdminData, AdminFacts, AdminHeader, CompanyBadge } from './AdminPieces'
import { ChangeDates } from './CompanyActions'
import { PaymentsTable } from './PaymentsTable'

type CompanyDetail = z.infer<typeof adminCompanyDetailSchema>

/** `/admin/companies/:companyId`: one customer: its subscription, people, use and payments. */
export function CompanyPage() {
  const { companyId = '' } = useParams()
  const { messages: m } = useLocale()
  const detail = useRemoteData(`admin:company:${companyId}`, () => getCompany(companyId))
  return (
    <div className="page">
      <BackLink to="/admin/companies">{m.admin.companies.title}</BackLink>
      <AdminData key={companyId} remote={detail}>
        {(data) => <Company detail={data} onChange={detail.reload} />}
      </AdminData>
    </div>
  )
}

function Company({ detail, onChange }: { detail: CompanyDetail; onChange: () => void }) {
  const { messages: m, locale } = useLocale()
  const t = m.admin.companyDetail
  const { company, usage, members } = detail
  const day = (value: string | null) => (value ? formatDay(value, locale) : '—')

  return (
    <>
      <AdminHeader
        title={company.name}
        description={formatMessage(t.owner, { owner: company.ownerName ?? company.ownerEmail })}
      >
        <ChangeDates company={company} onChange={onChange} />
      </AdminHeader>

      <AdminFacts
        facts={[
          { label: m.admin.status, value: <CompanyBadge company={company} /> },
          {
            label: m.admin.licenses,
            value: `${company.licensesUsed} / ${company.licenses}`,
            hint:
              company.upcomingLicenses === null
                ? null
                : formatMessage(m.admin.upcomingLicenses, {
                    licenses: company.upcomingLicenses,
                    date: day(company.upcomingFrom),
                  }),
          },
          { label: m.admin.trialEnds, value: day(company.trialEndsOn) },
          { label: m.admin.paidUntil, value: day(company.paidUntil) },
          {
            label: m.admin.created,
            value: detail.createdAt ? momentDay(detail.createdAt, locale) : '—',
            hint: detail.createdAt ? null : m.admin.unknownDate,
          },
        ]}
      />

      <section className="page-section">
        <div className="page-section__header">
          <div>
            <h2>{t.usage}</h2>
            <p>{t.usageHint}</p>
          </div>
        </div>
        <AdminFacts
          facts={[
            { label: t.counts.sites, value: usage.sites },
            {
              label: t.counts.tasks,
              value: usage.tasks,
              hint: formatMessage(t.tasksDone, { count: usage.tasksDone }),
            },
            { label: t.counts.progressNotes, value: usage.progressNotes },
            { label: t.counts.checkIns, value: usage.checkIns },
            { label: t.counts.reports, value: usage.reports },
            { label: t.counts.documents, value: usage.documents },
            { label: t.counts.plans, value: usage.plans },
            { label: t.counts.floorPlans, value: usage.floorPlans },
          ]}
        />
      </section>

      <section className="page-section">
        <div className="page-section__header">
          <h2>{t.members}</h2>
        </div>
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">{m.admin.person}</th>
                <th scope="col">{m.admin.role}</th>
                <th scope="col">{t.membership}</th>
                <th scope="col">{m.admin.account}</th>
                <th scope="col">{m.admin.lastSeen}</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.userId}>
                  <td>
                    <span className="admin-stack">
                      <Link className="table-link" to={`/admin/users/${member.userId}`}>
                        {member.fullName ?? member.email}
                      </Link>
                      {member.fullName ? <span className="cell-muted">{member.email}</span> : null}
                    </span>
                  </td>
                  <td>{member.role[locale]}</td>
                  <td>{m.admin.memberships[member.status]}</td>
                  <td>
                    <AccountBadge state={member.state} />
                  </td>
                  <td>{member.lastSeenAt ? formatDateTime(member.lastSeenAt, locale) : m.admin.never}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="page-section">
        <div className="page-section__header">
          <h2>{m.admin.payments.title}</h2>
        </div>
        <PaymentsTable payments={detail.payments} onChange={onChange} withCompany={false} />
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
