import { useEffect, useId, useRef, useState } from 'react'
import { useRemoteData } from '../../components/data/useRemoteData'
import { FilterTabs } from '../../components/filter'
import { ConfirmDialog } from '../../components/modal'
import { Notice, SkeletonTable } from '../../components/page'
import { formatDateTime, formatMessage, useLocale } from '../../i18n'
import { useCurrentOrganization } from '../organizations/organizations-context'
import { usePermissions } from '../permissions'
import { Avatar } from '../profile/Avatar'
import '../profile/profile.css'
import { BankDetailsModal } from './BankDetailsModal'
import { PersonModal } from './PersonModal'
import {
  listPayrollPeople,
  payrollErrorKind,
  resetPayrollPaid,
  revealCardNumber,
  setPayrollActive,
  setPayrollPaid,
  type PayrollPerson,
} from './payrollApi'
import { managesPayroll } from './payrollAccess'
import {
  addPerson,
  clearPaid,
  filterPeople,
  maskCard,
  replacePerson,
  withoutPerson,
  type PayrollFilter,
} from './payrollFormat'
import './payroll.css'

/** Which dialog is open: bank details of a person, or the person themselves (`null` adds a new one). */
type Dialog =
  | { kind: 'bank'; person: PayrollPerson }
  | { kind: 'person'; person: PayrollPerson | null }
  | { kind: 'reset' }

/**
 * `/payroll`: where the person who pays finds everyone to pay and their bank details, whether or not they are on a
 * team. A directory, not a payment: nothing here moves money. The list only ever holds masked cards; the full
 * number is fetched (and logged by the server) when someone copies it, and goes straight to the clipboard.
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
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [resetError, setResetError] = useState<string | null>(null)
  const busy = useRef(false)

  useEffect(() => {
    document.title = `${t.title} | Construx`
  }, [t.title])

  const nameOf = (person: PayrollPerson) => person.fullName || t.unnamed

  /** One request at a time from the row buttons, so a double click never sends twice. */
  async function run(person: PayrollPerson, task: () => Promise<void>) {
    if (busy.current) return
    busy.current = true
    setBusyId(person.id)
    setFeedback(null)
    try {
      await task()
    } finally {
      busy.current = false
      setBusyId(null)
    }
  }

  function copyCard(person: PayrollPerson) {
    return run(person, async () => {
      let card: string
      try {
        card = await revealCardNumber(organization.id, person.id)
      } catch (error) {
        setFeedback({ tone: 'error', text: t.error[payrollErrorKind(error)] })
        return
      }
      try {
        await navigator.clipboard.writeText(card)
        setFeedback({ tone: 'success', text: formatMessage(t.copied, { name: nameOf(person) }) })
      } catch {
        setFeedback({ tone: 'error', text: t.copyFailed })
      }
    })
  }

  function togglePaid(person: PayrollPerson) {
    return run(person, async () => {
      try {
        const saved = await setPayrollPaid(organization.id, person.id, person.paidAt === null)
        list.update((current) => replacePerson(current, saved))
        setFeedback({ tone: 'success', text: formatMessage(saved.paidAt ? t.markedPaid : t.markedUnpaid, { name: nameOf(saved) }) })
      } catch (error) {
        setFeedback({ tone: 'error', text: t.error[payrollErrorKind(error)] })
      }
    })
  }

  /** Starts the next round: everyone goes back to not paid, nothing else changes. */
  async function resetRound() {
    setResetError(null)
    try {
      const cleared = await resetPayrollPaid(organization.id)
      list.update((current) => clearPaid(current))
      setFeedback({
        tone: 'success',
        text: cleared > 0 ? formatMessage(t.reset.done, { count: cleared }) : t.reset.nothing,
      })
      setDialog(null)
    } catch (error) {
      setResetError(t.error[payrollErrorKind(error)])
    }
  }

  function toggleActive(person: PayrollPerson) {
    return run(person, async () => {
      try {
        const saved = await setPayrollActive(organization.id, person.id, !person.active)
        list.update((current) => replacePerson(current, saved))
        setFeedback({ tone: 'success', text: formatMessage(saved.active ? t.activated : t.deactivated, { name: nameOf(saved) }) })
      } catch (error) {
        setFeedback({ tone: 'error', text: t.error[payrollErrorKind(error)] })
      }
    })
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
        {canManage && data ? (
          <div className="payroll-header-actions">
            <button
              type="button"
              className="button"
              disabled={data.people.every((person) => person.paidAt === null)}
              onClick={() => {
                setResetError(null)
                setDialog({ kind: 'reset' })
              }}
            >
              {t.action.resetPaid}
            </button>
            <button type="button" className="button button--primary" onClick={() => setDialog({ kind: 'person', person: null })}>
              {t.action.addPerson}
            </button>
          </div>
        ) : null}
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
              <dt>{t.kpi.active}</dt>
              <dd className="payroll-kpis__value data-mono">{data.active}</dd>
              <dd className="payroll-kpis__hint">{t.kpi.activeHint}</dd>
            </div>
            <div className="payroll-kpis__item" data-tone={data.active > 0 && data.unpaid === 0 ? 'success' : undefined}>
              <dt>{t.kpi.paid}</dt>
              <dd className="payroll-kpis__value data-mono">
                {data.paid}
                <span className="payroll-kpis__of"> / {data.active}</span>
              </dd>
              <dd className="payroll-kpis__hint">{t.kpi.paidHint}</dd>
            </div>
            <div className="payroll-kpis__item">
              <dt>{t.kpi.unpaid}</dt>
              <dd className="payroll-kpis__value data-mono">{data.unpaid}</dd>
              <dd className="payroll-kpis__hint">{t.kpi.unpaidHint}</dd>
            </div>
            <div className="payroll-kpis__item" data-tone={data.missing > 0 ? 'warning' : undefined}>
              <dt>{t.kpi.missing}</dt>
              <dd className="payroll-kpis__value data-mono">{data.missing}</dd>
              <dd className="payroll-kpis__hint">{t.kpi.missingHint}</dd>
            </div>
            <div className="payroll-kpis__item">
              <dt>{t.kpi.inactive}</dt>
              <dd className="payroll-kpis__value data-mono">{data.inactive}</dd>
              <dd className="payroll-kpis__hint">{t.kpi.inactiveHint}</dd>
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
                { value: 'unpaid', label: t.filter.unpaid, count: data.unpaid },
                { value: 'paid', label: t.filter.paid, count: data.paid },
                { value: 'active', label: t.filter.active, count: data.active },
                { value: 'inactive', label: t.filter.inactive, count: data.inactive },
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
                    <th scope="col" className="payroll-table__paid">
                      {t.column.paid}
                    </th>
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
                    const external = person.kind === 'EXTERNAL'
                    return (
                      <tr key={person.id} data-inactive={person.active ? undefined : true} data-paid={person.paidAt ? true : undefined}>
                        <td className="payroll-table__paid">
                          {person.active ? (
                            <span className="payroll-paid">
                              <input
                                type="checkbox"
                                className="payroll-paid__check"
                                checked={person.paidAt !== null}
                                disabled={!canManage || busyId !== null}
                                aria-label={formatMessage(person.paidAt ? t.action.markUnpaidFor : t.action.markPaidFor, { name })}
                                onChange={() => void togglePaid(person)}
                              />
                              <span className="payroll-paid__text">
                                {person.paidAt ? (
                                  <>
                                    <span className="badge" data-tone="success">
                                      {t.paidState.paid}
                                    </span>
                                    <span className="cell-muted">
                                      {formatMessage(t.paidState.paidOn, { date: formatDateTime(person.paidAt, locale) })}
                                    </span>
                                  </>
                                ) : (
                                  <span className="cell-muted">{t.paidState.unpaid}</span>
                                )}
                              </span>
                            </span>
                          ) : (
                            <span className="cell-muted">{t.paidState.inactive}</span>
                          )}
                        </td>
                        <th scope="row">
                          <span className="payroll-person">
                            <Avatar fullName={person.fullName} avatarUrl={person.avatarUrl} decorative />
                            <span className="payroll-person__text">
                              <span className="payroll-person__name">{name}</span>
                              {person.position ? <span className="cell-muted">{person.position}</span> : null}
                              {person.phoneNumber ? <span className="cell-muted data-mono">{person.phoneNumber}</span> : null}
                            </span>
                            {external ? (
                              <span className="badge" data-tone="accent">
                                {t.badge.external}
                              </span>
                            ) : null}
                            {person.active ? null : (
                              <span className="badge" data-tone="muted">
                                {t.badge.inactive}
                              </span>
                            )}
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
                            {person.active ? (
                              <span className="badge" data-tone="warning">
                                {t.noDetails}
                              </span>
                            ) : (
                              <span className="cell-muted">{t.noDetails}</span>
                            )}
                          </td>
                        )}
                        <td className="cell-actions">
                          <span className="payroll-actions">
                            {bank ? (
                              <button
                                type="button"
                                className="button button--small"
                                aria-label={formatMessage(t.action.copyFor, { name })}
                                disabled={busyId !== null}
                                aria-busy={busyId === person.id}
                                onClick={() => void copyCard(person)}
                              >
                                {t.action.copy}
                              </button>
                            ) : null}
                            {canManage ? (
                              <>
                                <button
                                  type="button"
                                  className="button button--small"
                                  aria-label={formatMessage(bank ? t.action.editFor : t.action.addFor, { name })}
                                  onClick={() => setDialog({ kind: 'bank', person })}
                                >
                                  {bank ? t.action.edit : t.action.add}
                                </button>
                                {external ? (
                                  <button
                                    type="button"
                                    className="button button--small"
                                    aria-label={formatMessage(t.action.editPersonFor, { name })}
                                    onClick={() => setDialog({ kind: 'person', person })}
                                  >
                                    {t.action.editPerson}
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  className="button button--small"
                                  aria-label={formatMessage(person.active ? t.action.deactivateFor : t.action.activateFor, { name })}
                                  disabled={busyId !== null}
                                  aria-busy={busyId === person.id}
                                  onClick={() => void toggleActive(person)}
                                >
                                  {person.active ? t.action.deactivate : t.action.activate}
                                </button>
                              </>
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

      {dialog?.kind === 'reset' && data ? (
        <ConfirmDialog
          title={t.reset.title}
          body={formatMessage(t.reset.body, { count: data.paid })}
          confirmLabel={t.reset.confirm}
          pendingLabel={t.reset.pending}
          cancelLabel={t.reset.cancel}
          confirmTone="primary"
          error={resetError}
          onConfirm={resetRound}
          onClose={() => setDialog(null)}
        />
      ) : null}

      {dialog?.kind === 'bank' ? (
        <BankDetailsModal
          organizationId={organization.id}
          person={dialog.person}
          onClose={() => setDialog(null)}
          onSaved={(saved) => {
            list.update((current) => replacePerson(current, saved))
            setFeedback({ tone: 'success', text: formatMessage(t.modal.saved, { name: nameOf(saved) }) })
            setDialog(null)
          }}
          onRemoved={(removed) => {
            list.update((current) => replacePerson(current, { ...removed, bank: null }))
            setFeedback({ tone: 'success', text: formatMessage(t.modal.removed, { name: nameOf(removed) }) })
            setDialog(null)
          }}
        />
      ) : null}

      {dialog?.kind === 'person' ? (
        <PersonModal
          organizationId={organization.id}
          person={dialog.person ?? undefined}
          onClose={() => setDialog(null)}
          onSaved={(saved, created) => {
            list.update((current) => (created ? addPerson(current, saved) : replacePerson(current, saved)))
            setFeedback({ tone: 'success', text: formatMessage(created ? t.person.added : t.person.saved, { name: nameOf(saved) }) })
            // A new person is added to be paid: go straight to their bank details.
            setDialog(created ? { kind: 'bank', person: saved } : null)
          }}
          onRemoved={(removed) => {
            list.update((current) => withoutPerson(current, removed.id))
            setFeedback({ tone: 'success', text: formatMessage(t.person.removed, { name: nameOf(removed) }) })
            setDialog(null)
          }}
        />
      ) : null}
    </div>
  )
}
