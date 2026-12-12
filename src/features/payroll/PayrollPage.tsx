import { useEffect, useId, useRef, useState } from 'react'
import { useRemoteData } from '../../components/data/useRemoteData'
import { FilterTabs } from '../../components/filter'
import { Notice, SkeletonTable } from '../../components/page'
import { formatDateTime, formatMessage, useLocale } from '../../i18n'
import { useCurrentOrganization } from '../organizations/organizations-context'
import { usePermissions } from '../permissions'
import { Avatar } from '../profile/Avatar'
import '../profile/profile.css'
import { BankDetailsModal } from './BankDetailsModal'
import {
  listPayrollPeople,
  payrollErrorKind,
  revealCardNumber,
  type PayrollPerson,
} from './payrollApi'
import { managesPayroll } from './payrollAccess'
import { filterPeople, maskCard, replacePerson, type PayrollFilter } from './payrollFormat'
import './payroll.css'

/**
 * `/payroll`: where the person who pays the staff finds everyone's bank details. A directory, not a payment:
 * nothing here moves money. The list only ever holds masked cards; the full number is fetched (and logged by the
 * server) when someone copies it, and goes straight to the clipboard.
 */
export function PayrollPage() {
  const organization = useCurrentOrganization()
  const { messages: m, locale } = useLocale()
  const { access } = usePermissions()
  const t = m.payroll
  const canManage = managesPayroll(access)
  const searchId = useId()

  const list = useRemoteData(`${organization.id}:payroll`, () => listPayrollPeople(organization.id), {
    // Bank data is not kept for a later visit: the next one asks the server again.
    remember: false,
  })
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<PayrollFilter>('all')
  const [editing, setEditing] = useState<PayrollPerson | null>(null)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [copyingId, setCopyingId] = useState<string | null>(null)
  const copying = useRef(false)

  useEffect(() => {
    document.title = `${t.title} | Construx`
  }, [t.title])

  const nameOf = (person: PayrollPerson) => person.fullName || t.unnamed

  async function copyCard(person: PayrollPerson) {
    if (copying.current) return
    copying.current = true
    setCopyingId(person.membershipId)
    setFeedback(null)
    let card: string
    try {
      card = await revealCardNumber(organization.id, person.membershipId)
    } catch (error) {
      setFeedback({ tone: 'error', text: t.error[payrollErrorKind(error)] })
      copying.current = false
      setCopyingId(null)
      return
    }
    try {
      await navigator.clipboard.writeText(card)
      setFeedback({ tone: 'success', text: formatMessage(t.copied, { name: nameOf(person) }) })
    } catch {
      setFeedback({ tone: 'error', text: t.copyFailed })
    } finally {
      copying.current = false
      setCopyingId(null)
    }
  }

  const data = list.data
  const shown = data ? filterPeople(data.people, query, filter) : []

  return (
    <div className="page payroll">
      <header className="page-header">
        <div className="page-header__text">
          <h1>{t.title}</h1>
          <p>{t.subtitle}</p>
        </div>
      </header>
      <p className="payroll__security">{t.security}</p>

      {list.status === 'error' ? (
        <Notice tone="error" action={{ label: t.retry, onClick: list.reload }}>
          {t.loadError}
        </Notice>
      ) : !data ? (
        <SkeletonTable rows={6} columns={5} />
      ) : (
        <>
          <dl className="payroll-kpis" aria-label={t.kpi.label}>
            <div className="payroll-kpis__item">
              <dt>{t.kpi.people}</dt>
              <dd className="payroll-kpis__value data-mono">{data.total}</dd>
              <dd className="payroll-kpis__hint">{t.kpi.peopleHint}</dd>
            </div>
            <div className="payroll-kpis__item">
              <dt>{t.kpi.withDetails}</dt>
              <dd className="payroll-kpis__value data-mono">{data.withDetails}</dd>
              <dd className="payroll-kpis__hint">{t.kpi.withDetailsHint}</dd>
            </div>
            <div className="payroll-kpis__item" data-tone={data.missing > 0 ? 'warning' : undefined}>
              <dt>{t.kpi.missing}</dt>
              <dd className="payroll-kpis__value data-mono">{data.missing}</dd>
              <dd className="payroll-kpis__hint">{t.kpi.missingHint}</dd>
            </div>
          </dl>

          <div className="payroll-tools">
            <label htmlFor={searchId} className="payroll-tools__search">
              <span>{t.search}</span>
              <input
                id={searchId}
                type="search"
                className="form-field__control"
                value={query}
                placeholder={t.searchPlaceholder}
                autoComplete="off"
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            <FilterTabs
              label={t.filter.label}
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'all', label: t.filter.all, count: data.total },
                { value: 'missing', label: t.filter.missing, count: data.missing },
              ]}
            />
          </div>

          {feedback ? <Notice tone={feedback.tone}>{feedback.text}</Notice> : null}

          {shown.length === 0 ? (
            <p className="payroll__empty">{data.total === 0 ? t.empty : t.emptyFiltered}</p>
          ) : (
            <div className="table-scroll">
              <table className="data-table payroll-table">
                <thead>
                  <tr>
                    <th scope="col">{t.column.person}</th>
                    <th scope="col">{t.column.holder}</th>
                    <th scope="col">{t.column.bank}</th>
                    <th scope="col">{t.column.card}</th>
                    <th scope="col" className="cell-actions">
                      {t.column.actions}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((person) => {
                    const name = nameOf(person)
                    const bank = person.bank
                    return (
                      <tr key={person.membershipId}>
                        <th scope="row">
                          <span className="payroll-person">
                            <Avatar fullName={person.fullName} avatarUrl={person.avatarUrl} decorative />
                            <span>{name}</span>
                          </span>
                        </th>
                        {bank ? (
                          <>
                            <td>{bank.holderName}</td>
                            <td>{bank.bankName}</td>
                            <td>
                              <span className="data-mono">{maskCard(bank.cardLast4)}</span>
                              <span className="cell-muted payroll-table__updated">
                                {formatMessage(t.updated, { date: formatDateTime(bank.updatedAt, locale) })}
                              </span>
                            </td>
                          </>
                        ) : (
                          <td colSpan={3}>
                            <span className="badge" data-tone="warning">
                              {t.noDetails}
                            </span>
                          </td>
                        )}
                        <td className="cell-actions">
                          <span className="payroll-actions">
                            {bank ? (
                              <button
                                type="button"
                                className="button button--small"
                                aria-label={formatMessage(t.action.copyFor, { name })}
                                disabled={copyingId !== null}
                                aria-busy={copyingId === person.membershipId}
                                onClick={() => void copyCard(person)}
                              >
                                {t.action.copy}
                              </button>
                            ) : null}
                            {canManage ? (
                              <button
                                type="button"
                                className="button button--small"
                                aria-label={formatMessage(bank ? t.action.editFor : t.action.addFor, { name })}
                                onClick={() => setEditing(person)}
                              >
                                {bank ? t.action.edit : t.action.add}
                              </button>
                            ) : null}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {editing ? (
        <BankDetailsModal
          organizationId={organization.id}
          person={editing}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            list.update((current) => replacePerson(current, saved))
            setFeedback({ tone: 'success', text: formatMessage(t.modal.saved, { name: nameOf(saved) }) })
            setEditing(null)
          }}
          onRemoved={(removed) => {
            list.update((current) => replacePerson(current, { ...removed, bank: null }))
            setFeedback({ tone: 'success', text: formatMessage(t.modal.removed, { name: nameOf(removed) }) })
            setEditing(null)
          }}
        />
      ) : null}
    </div>
  )
}
