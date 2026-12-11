import { FinanceChartSkeleton } from './FinanceSkeletons'
import { useState } from 'react'
import { useRemoteData } from '../../components/data/useRemoteData'
import { Notice } from '../../components/page'
import '../../components/switcher/segmented-switch.css'
import { formatMessage, intlLocales, useLocale } from '../../i18n'
import { getMonthlyExpenses } from './orgFinanceApi'
import { burnChartLayout, financePeriod, financeRanges, type FinanceRange } from './orgFinanceCharts'
import { monthLongText, monthShortText } from './orgFinanceFormat'
import { useCurrency } from '../../currency'

type BudgetBurnChartProps = { organizationId: string }

/** Percent string for inline geometry, rounded to keep the DOM small. */
function pct(share: number): string {
  return `${Math.round(share * 10000) / 100}%`
}

/** Polyline points across the columns for the non-null shares (x at each column's centre). */
function polyline(shares: (number | null)[]): string {
  return shares
    .flatMap((share, index) => (share === null ? [] : [`${((index + 0.5) / shares.length) * 100},${100 - share * 100}`]))
    .join(' ')
}

/**
 * The spending curve (ADR 0014): monthly spend as bars, spending to date as a line and the company
 * budget as a ceiling, with work progress as a dashed line, all on one percent axis, for the last 3 or
 * 6 months or the year in progress (default). A visually hidden table carries the same numbers.
 */
export function BudgetBurnChart({ organizationId }: BudgetBurnChartProps) {
  const { messages: m, locale } = useLocale()
  const { money } = useCurrency()
  const t = m.orgFinance.burn
  const [range, setRange] = useState<FinanceRange>('1Y')
  const monthly = useRemoteData(`${organizationId}:finance-monthly:${range}`, () =>
    getMonthlyExpenses(organizationId, financePeriod(range, new Date())),
  )

  const data = monthly.data
  const layout = data ? burnChartLayout(data) : null
  const hasData =
    !!data &&
    (data.spentBefore > 0 || data.months.some((month) => month.spent > 0 || (month.progressPct ?? 0) > 0))
  const hasBudget = layout?.ceiling != null
  const hasTasks = (layout?.taskCount ?? 0) > 0

  const oneDecimal = new Intl.NumberFormat(intlLocales[locale], { minimumFractionDigits: 1, maximumFractionDigits: 1 })
  const whole = new Intl.NumberFormat(intlLocales[locale], { maximumFractionDigits: 0 })
  const percent = (value: number) => formatMessage(t.tickLabel, { value: oneDecimal.format(value) })
  const tick = (value: number) => formatMessage(t.tickLabel, { value: whole.format(value) })

  const gapText =
    layout?.gap == null
      ? null
      : layout.gap > 0
        ? formatMessage(t.gapAhead, { points: whole.format(layout.gap) })
        : layout.gap < 0
          ? formatMessage(t.gapBehind, { points: whole.format(-layout.gap) })
          : t.gapEven

  return (
    <section className="page-section org-panel org-burn" aria-labelledby="org-burn-heading">
      <div className="page-section__header">
        <div>
          <h2 id="org-burn-heading">{t.title}</h2>
          <p>{t.description}</p>
        </div>
        <div className="segmented-switch" role="group" aria-label={t.rangeLabel}>
          {financeRanges.map((option) => (
            <button
              key={option}
              type="button"
              className={option === range ? 'is-active' : undefined}
              aria-pressed={option === range}
              aria-label={t.rangeName[option]}
              title={t.rangeName[option]}
              onClick={() => setRange(option)}
            >
              {t.range[option]}
            </button>
          ))}
        </div>
      </div>

      <div className="org-burn__body">
        {monthly.status === 'error' ? (
          <Notice tone="error" action={{ label: m.orgFinance.retry, onClick: monthly.reload }}>
            {t.loadError}
          </Notice>
        ) : !layout || !data ? (
          <FinanceChartSkeleton />
        ) : !hasData ? (
          <p className="org-finance__empty">{t.empty}</p>
        ) : (
          <>
            <ul className="org-burn__legend">
              {hasBudget ? (
                <li>
                  <span className="org-burn__key org-burn__key--bar" aria-hidden="true" />
                  {t.monthly}
                </li>
              ) : null}
              {hasBudget ? (
                <li>
                  <span className="org-burn__key org-burn__key--line" aria-hidden="true" />
                  {t.cumulative}
                </li>
              ) : null}
              {hasTasks ? (
                <li>
                  <span className="org-burn__key org-burn__key--progress" aria-hidden="true" />
                  {t.progress}
                </li>
              ) : null}
              {hasBudget ? (
                <li>
                  <span className="org-burn__key org-burn__key--ceiling" aria-hidden="true" />
                  {formatMessage(t.ceilingValue, { amount: money(data.totalBudget) })}
                </li>
              ) : null}
            </ul>

            <div className="org-burn__chart">
              <p className="org-burn__axis-title" aria-hidden="true">
                {t.axisLabel}
              </p>
              <ol className="org-burn__ticks" aria-hidden="true">
                {layout.axis.ticks.map((value) => (
                  <li key={value} style={{ bottom: pct(value / layout.axis.top) }}>
                    {tick(value)}
                  </li>
                ))}
              </ol>

              <div
                className="org-burn__plot"
                role="img"
                aria-label={formatMessage(t.chartLabel, { period: t.rangeName[range] })}
              >
                {layout.axis.ticks.slice(1).map((value) => (
                  <div
                    key={value}
                    className="org-burn__grid"
                    style={{ bottom: pct(value / layout.axis.top) }}
                    aria-hidden="true"
                  />
                ))}
                {layout.ceiling !== null ? (
                  <div className="org-burn__ceiling" style={{ bottom: pct(layout.ceiling) }} aria-hidden="true" />
                ) : null}
                <svg className="org-burn__lines" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  {hasBudget ? (
                    <polyline
                      className="org-burn__spend"
                      points={polyline(layout.points.map((point) => point.line))}
                      vectorEffect="non-scaling-stroke"
                    />
                  ) : null}
                  {hasTasks ? (
                    <polyline
                      className="org-burn__progress"
                      points={polyline(layout.points.map((point) => point.progress))}
                      vectorEffect="non-scaling-stroke"
                    />
                  ) : null}
                </svg>
                <ol className="org-burn__bars" aria-hidden="true">
                  {layout.points.map((point) => (
                    <li key={point.month} className="org-burn__column">
                      <span className="org-burn__tip data-mono">
                        {monthLongText(point.month, locale)}
                        <br />
                        {formatMessage(t.tipLine, { label: t.monthly, amount: money(point.spent) })}
                        <br />
                        {point.spentPct === null
                          ? formatMessage(t.tipLine, { label: t.cumulative, amount: money(point.cumulative) })
                          : formatMessage(t.tipSpent, {
                              label: t.cumulative,
                              amount: money(point.cumulative),
                              pct: percent(point.spentPct),
                            })}
                        {hasTasks && point.progressPct !== null ? (
                          <>
                            <br />
                            {formatMessage(t.tipProgress, {
                              label: t.progress,
                              pct: percent(point.progressPct),
                              done: whole.format(point.tasksDone),
                              total: whole.format(layout.taskCount),
                            })}
                          </>
                        ) : null}
                      </span>
                      {point.bar !== null ? (
                        <span
                          className="org-burn__bar"
                          data-over={
                            layout.overBudgetFrom !== null && point.month >= layout.overBudgetFrom ? 'true' : undefined
                          }
                          style={{ height: pct(point.bar) }}
                        />
                      ) : null}
                      {point.progress !== null ? (
                        <span className="org-burn__dot" style={{ bottom: pct(point.progress) }} />
                      ) : null}
                    </li>
                  ))}
                </ol>
              </div>

              <ol className="org-burn__axis" aria-hidden="true">
                {layout.points.map((point) => (
                  <li key={point.month}>{monthShortText(point.month, locale)}</li>
                ))}
              </ol>
            </div>

            <div className="org-burn__notes">
              {gapText ? <p className="org-burn__gap">{gapText}</p> : null}
              {layout.overBudgetFrom ? (
                <p className="org-burn__overrun">
                  {formatMessage(t.overrunFrom, { month: monthLongText(layout.overBudgetFrom, locale) })}
                </p>
              ) : null}
              {!hasBudget ? <p className="org-burn__note">{t.noBudget}</p> : null}
              {!hasTasks ? <p className="org-burn__note">{t.noTasks}</p> : null}
            </div>

            <table className="visually-hidden">
              <caption>{t.tableCaption}</caption>
              <thead>
                <tr>
                  <th scope="col">{t.column.month}</th>
                  <th scope="col">{t.column.spent}</th>
                  <th scope="col">{t.column.cumulative}</th>
                  <th scope="col">{t.column.spentPct}</th>
                  <th scope="col">{t.column.progress}</th>
                </tr>
              </thead>
              <tbody>
                {layout.points.map((point) => (
                  <tr key={point.month}>
                    <th scope="row">{monthLongText(point.month, locale)}</th>
                    <td>{money(point.spent)}</td>
                    <td>{money(point.cumulative)}</td>
                    <td>{point.spentPct === null ? '' : percent(point.spentPct)}</td>
                    <td>
                      {point.progressPct === null
                        ? ''
                        : `${percent(point.progressPct)} (${whole.format(point.tasksDone)}/${whole.format(layout.taskCount)})`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </section>
  )
}
