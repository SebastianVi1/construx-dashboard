import { Link } from 'react-router'
import { formatMessage, useLocale } from '../../i18n'
import { formatDay } from '../billing/billingRules'
import type { AdminPayment } from './adminApi'
import { momentDay, pesos } from './adminFormat'
import { PaymentBadge } from './AdminPieces'
import { ResolveRequest } from './CompanyActions'

type PaymentsTableProps = { payments: AdminPayment[]; onChange: () => void; withCompany?: boolean }

/** Payment requests, newest first; a pending one carries its two answers. */
export function PaymentsTable({ payments, onChange, withCompany = true }: PaymentsTableProps) {
  const { messages: m, locale } = useLocale()
  const t = m.admin.payments
  if (payments.length === 0) return <p className="admin-empty">{t.empty}</p>

  return (
    <div className="table-scroll">
      <table className="data-table">
        <thead>
          <tr>
            {withCompany ? <th scope="col">{m.admin.company}</th> : null}
            <th scope="col">{t.concept}</th>
            <th scope="col" className="cell-number">
              {t.amount}
            </th>
            <th scope="col">{t.reference}</th>
            <th scope="col">{t.requested}</th>
            <th scope="col">{m.admin.status}</th>
            <th scope="col">{t.resolved}</th>
          </tr>
        </thead>
        <tbody>
          {payments.map((payment) => (
            <tr key={payment.id}>
              {withCompany ? (
                <td>
                  <Link className="table-link" to={`/admin/companies/${payment.companyId}`}>
                    {payment.companyName}
                  </Link>
                </td>
              ) : null}
              <td>
                <span className="admin-stack">
                  <span>{formatMessage(t.what, { type: m.admin.types[payment.type], licenses: payment.licenses })}</span>
                  {payment.status === 'CONFIRMED' && payment.periodFrom && payment.periodUntil ? (
                    <span className="cell-muted">
                      {formatMessage(t.period, {
                        from: formatDay(payment.periodFrom, locale),
                        until: formatDay(payment.periodUntil, locale),
                      })}
                    </span>
                  ) : null}
                </span>
              </td>
              <td className="data-mono cell-number">{pesos(payment.amount)}</td>
              <td className="data-mono">{payment.reference}</td>
              <td>
                <span className="admin-stack">
                  <span>{momentDay(payment.requestedAt, locale)}</span>
                  <span className="cell-muted">{payment.requestedBy}</span>
                </span>
              </td>
              <td>
                <PaymentBadge status={payment.status} />
              </td>
              <td>
                {payment.status === 'PENDING' ? (
                  <ResolveRequest
                    companyName={payment.companyName}
                    request={payment}
                    summary={formatMessage(t.summary, {
                      type: m.admin.types[payment.type],
                      licenses: payment.licenses,
                      amount: pesos(payment.amount),
                      reference: payment.reference,
                    })}
                    onChange={onChange}
                  />
                ) : payment.resolvedAt ? (
                  <span className="admin-stack">
                    <span>{momentDay(payment.resolvedAt, locale)}</span>
                    {payment.resolvedBy ? <span className="cell-muted">{payment.resolvedBy}</span> : null}
                  </span>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
