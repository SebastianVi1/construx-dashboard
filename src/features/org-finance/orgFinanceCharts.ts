import { expenseCategories, type ExpenseCategory } from '../finance/financeApi'
import type { FinancePeriod, MonthlyExpenses } from './orgFinanceApi'

export const financeRanges = ['3M', '6M', '1Y'] as const

export type FinanceRange = (typeof financeRanges)[number]

function isoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/**
 * Period behind each selector, ending today: 3M and 6M start on the first day of the month
 * 2 and 5 months back (the current month counts), 1Y is the year in progress.
 */
export function financePeriod(range: FinanceRange, today: Date): FinancePeriod {
  const start =
    range === '1Y'
      ? new Date(today.getFullYear(), 0, 1)
      : new Date(today.getFullYear(), today.getMonth() - (range === '3M' ? 2 : 5), 1)
  return { from: isoDate(start), to: isoDate(today) }
}

export type BurnPoint = {
  month: string
  spent: number
  /** Spent to date: everything before the period plus this period up to and including this month. */
  cumulative: number
  /** Spent to date as a percent of the company budget; null without a budget. */
  spentPct: number | null
  /** Share of all tasks done by the end of this month (0 to 100); null without tasks. */
  progressPct: number | null
  tasksDone: number
  /** Heights as a share of `axis.top` (0..1); null when the series is not drawn. */
  bar: number | null
  line: number | null
  progress: number | null
}

export type BurnChartLayout = {
  /** One percent axis for every series: 0 to `top`, labelled at `ticks`. */
  axis: { top: number; ticks: number[] }
  /** Height of the budget ceiling (100 %) as a share of `axis.top`; null without a budget. */
  ceiling: number | null
  points: BurnPoint[]
  /** First month whose spend to date passed the budget, if any. */
  overBudgetFrom: string | null
  /** Spend minus progress in whole points at the last month that has both; null when none has. */
  gap: number | null
  taskCount: number
}

/** Axis top: 100, or the spend peak rounded up to the next step (25 up to 200 %, 50 above). */
function percentAxis(peak: number): BurnChartLayout['axis'] {
  const step = peak <= 200 ? 25 : 50
  // The epsilon keeps a float like 200.00000000000003 from adding a whole step.
  const top = Math.ceil(peak / step - 1e-9) * step
  const ticks: number[] = []
  for (let tick = 0; tick <= top; tick += step) ticks.push(tick)
  return { top, ticks }
}

/**
 * The spending curve (ADR 0014): spend to date against the company budget and task progress against
 * all tasks, both cumulative and on one percent axis. Monthly bars are each month's spend as a percent
 * of the budget. Without a budget only progress is drawn; without tasks there is no progress line.
 */
export function burnChartLayout(data: MonthlyExpenses): BurnChartLayout {
  const { totalBudget, spentBefore, taskCount, months } = data
  const hasBudget = totalBudget > 0
  const ofBudget = (amount: number) => (hasBudget ? (amount * 100) / totalBudget : null)

  let running = spentBefore
  const series = months.map((month) => {
    running += month.spent
    return {
      month,
      cumulative: running,
      spentPct: ofBudget(running),
      progressPct: taskCount > 0 ? month.progressPct : null,
    }
  })

  const peak = series.reduce((max, point) => Math.max(max, point.spentPct ?? 0), 100)
  const axis = percentAxis(peak)
  const share = (percent: number | null) => (percent === null ? null : percent / axis.top)

  const over = hasBudget ? series.find((point) => point.cumulative > totalBudget) : undefined
  const last = series.findLast((point) => point.spentPct !== null && point.progressPct !== null)
  // `+ 0` turns a -0 from rounding (for example -0.4) into 0.
  const gap = last ? Math.round(last.spentPct! - last.progressPct!) + 0 : null

  return {
    axis,
    ceiling: hasBudget ? 100 / axis.top : null,
    points: series.map(({ month, cumulative, spentPct, progressPct }) => ({
      month: month.month,
      spent: month.spent,
      cumulative,
      spentPct,
      progressPct,
      tasksDone: month.tasksDone,
      bar: share(ofBudget(month.spent)),
      line: share(spentPct),
      progress: share(progressPct),
    })),
    overBudgetFrom: over ? over.month.month : null,
    gap,
    taskCount,
  }
}

export type DonutSlice = { category: ExpenseCategory; amount: number; share: number; offset: number }

/** Categories with spend, in the fixed category order, each with its share and where its arc starts. */
export function donutSlices(byCategory: { category: ExpenseCategory; amount: number }[]): DonutSlice[] {
  const amounts = new Map(byCategory.map((entry) => [entry.category, entry.amount]))
  const spent = expenseCategories.filter((category) => (amounts.get(category) ?? 0) > 0)
  const total = spent.reduce((sum, category) => sum + (amounts.get(category) ?? 0), 0)
  let offset = 0
  return spent.map((category) => {
    const amount = amounts.get(category) ?? 0
    const slice = { category, amount, share: amount / total, offset }
    offset += slice.share
    return slice
  })
}
