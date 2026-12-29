import { useState } from 'react'
import { useRemoteData } from '../../components/data/useRemoteData'
import { FilterTabs } from '../../components/filter'
import { Notice } from '../../components/page'
import { useLocale } from '../../i18n'
import { allPayments, listPayments, paymentStatuses } from './adminApi'
import { AdminData, AdminHeader, AdminPager } from './AdminPieces'
import { oneOf, pageIndex } from './adminRules'
import { downloadCsv } from './csv'
import { PaymentsTable } from './PaymentsTable'
import { useAdminFilters } from './useAdminFilters'

const filters = ['ALL', ...paymentStatuses] as const

/** `/admin/payments`: transfers waiting for an answer, and every earlier one. */
export function PaymentsPage() {
  const { messages: m } = useLocale()
  const t = m.admin.payments
  const [params, change] = useAdminFilters()
  const filter = oneOf(params.get('status'), filters, 'ALL')
  const status = filter === 'ALL' ? null : filter
  const page = pageIndex(params.get('page'))
  const payments = useRemoteData(`admin:payments:${filter}:${page}`, () => listPayments(status, page))
  const [exporting, setExporting] = useState(false)
  const [exportFailed, setExportFailed] = useState(false)

  async function exportRows() {
    setExporting(true)
    setExportFailed(false)
    try {
      const rows = await allPayments(status)
      downloadCsv('construx-payments.csv', [
        [m.admin.company, t.type, t.licenses, `${t.amount} (MXN)`, t.reference, m.admin.status, t.requested, t.resolved, t.from, t.until],
        ...rows.map((row) => [
          row.companyName,
          m.admin.types[row.type],
          row.licenses,
          row.amount,
          row.reference,
          m.admin.paymentStatuses[row.status],
          row.requestedAt,
          row.resolvedAt,
          row.periodFrom,
          row.periodUntil,
        ]),
      ])
    } catch {
      setExportFailed(true)
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="page page--wide">
      <AdminHeader title={t.title} description={t.description}>
        <button type="button" className="button button--small" disabled={exporting} onClick={() => void exportRows()}>
          {exporting ? m.admin.exporting : m.admin.export}
        </button>
      </AdminHeader>
      {exportFailed ? <Notice tone="error">{m.admin.exportError}</Notice> : null}
      <AdminData remote={payments}>
        {(data) => (
          <>
            <FilterTabs
              label={m.admin.status}
              options={filters.map((option) => ({
                value: option,
                label: option === 'ALL' ? m.admin.all : m.admin.paymentStatuses[option],
                count:
                  option === 'ALL'
                    ? Object.values(data.counts).reduce((sum, count) => sum + count, 0)
                    : (data.counts[option] ?? 0),
              }))}
              value={filter}
              onChange={(option) => change({ status: option === 'ALL' ? null : option })}
            />
            <PaymentsTable payments={data.items} onChange={payments.reload} />
            <AdminPager {...data} onPage={(next) => change({ page: next })} />
          </>
        )}
      </AdminData>
    </div>
  )
}
