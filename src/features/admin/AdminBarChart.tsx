import { useLocale } from '../../i18n'
import { countAxis, labelledColumns } from './adminCharts'

type Point = {
  /** Unique key. */
  id: string
  /** Under the axis, e.g. "Mar 3". */
  short: string
  /** In the tooltip and the table, e.g. "Week of March 3, 2030". */
  long: string
  value: number
}

type AdminBarChartProps = {
  title: string
  description: string
  points: Point[]
  /** The full value, for the tooltip, the label and the table. */
  format: (value: number) => string
  /** A shorter one for the axis; `format` by default. */
  formatTick?: (value: number) => string
  /** Table headings: what a column is, and what is counted. */
  columns: [string, string]
  /** Shown instead of a chart when every value is zero. */
  empty: string
}

const pct = (share: number) => `${Math.round(share * 10000) / 100}%`

/** One series over time as columns. The table under it gives every number without a pointer. */
export function AdminBarChart({
  title,
  description,
  points,
  format,
  formatTick = format,
  columns,
  empty,
}: AdminBarChartProps) {
  const { messages: m } = useLocale()
  const peak = Math.max(0, ...points.map((point) => point.value))
  const { top, ticks } = countAxis(peak)
  const labelled = labelledColumns(points.length)

  return (
    <section className="admin-panel" aria-label={title}>
      <header className="admin-panel__header">
        <h2>{title}</h2>
        <p>{description}</p>
      </header>
      {peak === 0 ? (
        <p className="admin-empty admin-chart__empty">{empty}</p>
      ) : (
        <>
          <div className="admin-chart" aria-hidden="true">
            <ol
              className="admin-chart__ticks"
              style={{ minWidth: `${Math.max(...ticks.map((tick) => formatTick(tick).length))}ch` }}
            >
              {ticks.map((tick) => (
                <li key={tick} style={{ bottom: pct(tick / top) }}>
                  {formatTick(tick)}
                </li>
              ))}
            </ol>
            <div className="admin-chart__plot">
              {ticks.slice(1).map((tick) => (
                <div key={tick} className="admin-chart__grid" style={{ bottom: pct(tick / top) }} />
              ))}
              <ol className="admin-chart__columns">
                {points.map((point, index) => (
                  <li
                    key={point.id}
                    data-side={index < points.length / 3 ? 'start' : index >= (points.length * 2) / 3 ? 'end' : undefined}
                  >
                    {point.value > 0 ? (
                      <span className="admin-chart__bar" style={{ height: pct(point.value / top) }} />
                    ) : null}
                    <span className="admin-chart__tip">
                      <strong>{format(point.value)}</strong>
                      {point.long}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <ol className="admin-chart__axis">
              {points.map((point, index) => (
                <li key={point.id}>{labelled.has(index) ? <span>{point.short}</span> : null}</li>
              ))}
            </ol>
          </div>
          <details className="admin-chart__table">
            <summary>{m.admin.viewTable}</summary>
            <div className="table-scroll">
              <table aria-label={title} className="data-table data-table--compact">
                <thead>
                  <tr>
                    <th scope="col">{columns[0]}</th>
                    <th scope="col" className="cell-number">{columns[1]}</th>
                  </tr>
                </thead>
                <tbody>
                  {points.map((point) => (
                    <tr key={point.id}>
                      <th scope="row">{point.long}</th>
                      <td className="data-mono cell-number">{format(point.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </section>
  )
}
