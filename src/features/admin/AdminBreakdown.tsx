import { Link } from 'react-router'
import { sharePercent } from './adminCharts'

type AdminBreakdownProps = {
  title: string
  description: string
  rows: { id: string; label: string; count: number; to?: string }[]
  empty: string
}

/** How a total splits, as one labelled bar per part; every count is written beside its bar. */
export function AdminBreakdown({ title, description, rows, empty }: AdminBreakdownProps) {
  const total = rows.reduce((sum, row) => sum + row.count, 0)
  const peak = Math.max(1, ...rows.map((row) => row.count))

  return (
    <section className="admin-panel" aria-label={title}>
      <header className="admin-panel__header">
        <h2>{title}</h2>
        <p>{description}</p>
      </header>
      {total === 0 ? (
        <p className="admin-empty">{empty}</p>
      ) : (
        <ul className="admin-breakdown">
          {rows.map((row) => (
            <li key={row.id} title={`${row.label}: ${sharePercent(row.count, total)}%`}>
              {row.to ? (
                <Link className="table-link" to={row.to}>
                  {row.label}
                </Link>
              ) : (
                <span>{row.label}</span>
              )}
              <span className="admin-breakdown__track" aria-hidden="true">
                {row.count > 0 ? <span style={{ width: `${(row.count / peak) * 100}%` }} /> : null}
              </span>
              <span className="data-mono">{row.count}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
