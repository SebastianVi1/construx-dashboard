import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { RemoteData } from '../../components/data/useRemoteData'
import { Notice, SkeletonList } from '../../components/page'
import { formatMessage, useLocale } from '../../i18n'
import { ApiError } from '../../lib/http'
import type { AccountState, AdminCompany, AdminPayment } from './adminApi'

/** A page's title block; it also names the browser tab. */
export function AdminHeader({ title, description, children }: { title: string; description: ReactNode; children?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} | Construx`
  }, [title])
  return (
    <header className="page-header">
      <div className="page-header__text">
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children}
    </header>
  )
}

/**
 * Loading, failure or the data. A new filter or page keeps the previous rows, dimmed, until the new ones arrive.
 */
export function AdminData<T>({ remote, children }: { remote: RemoteData<T>; children: (data: T) => ReactNode }) {
  const { messages: m } = useLocale()
  const [shown, setShown] = useState(remote.data)
  if (remote.data !== undefined && remote.data !== shown) setShown(remote.data)

  if (remote.status === 'error') {
    const missing = remote.error instanceof ApiError && remote.error.status === 404
    return (
      <Notice tone="error" action={missing ? undefined : { label: m.workspace.retry, onClick: remote.reload }}>
        {missing ? m.admin.notFound : m.admin.error}
      </Notice>
    )
  }
  const data = remote.data ?? shown
  if (data === undefined) return <SkeletonList rows={6} />
  return (
    <div className="admin-data" aria-busy={remote.data === undefined}>
      {children(data)}
    </div>
  )
}

const statusTones = { TRIAL: 'accent', ACTIVE: 'success', GRACE: 'warning', READ_ONLY: 'danger' } as const
const stateTones = { ACTIVE: 'success', UNVERIFIED: 'warning', DISABLED: 'danger' } as const
const paymentTones = { PENDING: 'warning', CONFIRMED: 'success', REJECTED: 'danger', CANCELLED: 'muted' } as const

export function CompanyBadge({ company }: { company: Pick<AdminCompany, 'status' | 'deleted'> }) {
  const { messages: m } = useLocale()
  return company.deleted ? (
    <span className="badge" data-tone="muted">
      {m.admin.deleted}
    </span>
  ) : (
    <span className="badge" data-tone={statusTones[company.status]}>
      {m.billing.statuses[company.status]}
    </span>
  )
}

export function AccountBadge({ state }: { state: AccountState }) {
  const { messages: m } = useLocale()
  return (
    <span className="badge" data-tone={stateTones[state]}>
      {m.admin.states[state]}
    </span>
  )
}

export function PaymentBadge({ status }: { status: AdminPayment['status'] }) {
  const { messages: m } = useLocale()
  return (
    <span className="badge" data-tone={paymentTones[status]}>
      {m.admin.paymentStatuses[status]}
    </span>
  )
}

/** Applies what is typed once the typing pauses. */
export function AdminSearch({ label, value, onSearch }: { label: string; value: string; onSearch: (text: string) => void }) {
  const [text, setText] = useState(value)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  return (
    <input
      type="search"
      className="admin-search"
      placeholder={label}
      aria-label={label}
      value={text}
      onChange={(event) => {
        const typed = event.target.value
        setText(typed)
        clearTimeout(timer.current)
        timer.current = setTimeout(() => onSearch(typed.trim()), 250)
      }}
    />
  )
}

type PagerProps = { page: number; size: number; total: number; onPage: (page: string | null) => void }

/** Previous and next; hidden while everything fits on one page. */
export function AdminPager({ page, size, total, onPage }: PagerProps) {
  const { messages: m } = useLocale()
  const t = m.admin.pager
  const pages = Math.ceil(total / size)
  if (pages <= 1 && page === 0) return null
  return (
    <nav className="admin-pager" aria-label={t.label}>
      <button type="button" className="button button--small" disabled={page === 0} onClick={() => onPage(page > 1 ? String(page) : null)}>
        {t.previous}
      </button>
      <span>{formatMessage(t.position, { page: page + 1, pages: Math.max(pages, 1) })}</span>
      <button type="button" className="button button--small" disabled={page + 1 >= pages} onClick={() => onPage(String(page + 2))}>
        {t.next}
      </button>
    </nav>
  )
}

/** Label and value pairs in one band. */
export function AdminFacts({ facts }: { facts: { label: string; value: ReactNode; hint?: ReactNode }[] }) {
  return (
    <dl className="admin-facts">
      {facts.map((fact) => (
        <div key={fact.label}>
          <dt>{fact.label}</dt>
          <dd className="admin-facts__value">{fact.value}</dd>
          {fact.hint ? <dd className="admin-facts__hint">{fact.hint}</dd> : null}
        </div>
      ))}
    </dl>
  )
}
