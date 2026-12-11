import { describe, expect, it } from 'bun:test'
import { permissionActions, type MyAccess } from '../../../features/permissions/can'
import type { MonthlyExpenses } from '../../../features/org-finance/orgFinanceApi'
import { workspaceNavItems } from '../../../features/organizations/workspaceNav'
import { seesOrgFinance, workspaceHomePath } from '../../../features/org-finance/orgFinanceAccess'
import { burnChartLayout, donutSlices, financePeriod } from '../../../features/org-finance/orgFinanceCharts'
import { seededRoles } from '../../support/seededRoles'

function access(permissions: MyAccess['permissions']): MyAccess {
  return { membershipId: 'm-1', role: { code: 'R', name: 'Role' }, permissions }
}

describe('financePeriod', () => {
  const today = new Date(2026, 10, 4)

  it('defaults to the year in progress for 1Y', () => {
    expect(financePeriod('1Y', today)).toEqual({ from: '2026-01-01', to: '2026-11-04' })
  })

  it('covers the current month and the previous ones for 3M and 6M', () => {
    expect(financePeriod('3M', today)).toEqual({ from: '2026-09-01', to: '2026-11-04' })
    expect(financePeriod('6M', today)).toEqual({ from: '2026-06-01', to: '2026-11-04' })
  })

  it('crosses into the previous year', () => {
    expect(financePeriod('6M', new Date(2026, 1, 10))).toEqual({ from: '2025-09-01', to: '2026-02-10' })
  })
})

describe('burnChartLayout', () => {
  type Month = { month: string; spent: number; tasksDone?: number; progressPct?: number | null }

  function response(
    input: { totalBudget: number; spentBefore?: number; taskCount?: number },
    months: Month[],
  ): MonthlyExpenses {
    return {
      totalBudget: input.totalBudget,
      spentBefore: input.spentBefore ?? 0,
      taskCount: input.taskCount ?? 0,
      months: months.map((month) => ({ tasksDone: 0, progressPct: null, ...month })),
    }
  }

  function expectClose(actual: (number | null)[], expected: (number | null)[]) {
    expect(actual).toHaveLength(expected.length)
    expected.forEach((value, index) => {
      if (value === null) expect(actual[index]).toBeNull()
      else expect(actual[index]).toBeCloseTo(value, 9)
    })
  }

  const under = response({ totalBudget: 500000, spentBefore: 50000, taskCount: 10 }, [
    { month: '2026-01', spent: 100000, tasksDone: 1, progressPct: 10 },
    { month: '2026-02', spent: 0, tasksDone: 2, progressPct: 20 },
    { month: '2026-03', spent: 150000, tasksDone: 3, progressPct: 30 },
  ])

  it('adds spentBefore to the spend to date and expresses it as a percent of the budget', () => {
    const layout = burnChartLayout(under)
    expect(layout.points.map((point) => point.cumulative)).toEqual([150000, 150000, 300000])
    expectClose(layout.points.map((point) => point.spentPct), [30, 30, 60])
    expectClose(layout.points.map((point) => point.progressPct), [10, 20, 30])
    expect(layout.points.map((point) => point.tasksDone)).toEqual([1, 2, 3])
    expect(layout.taskCount).toBe(10)
  })

  it('draws every series on one axis from 0 to 100 under budget, with a tick every 25', () => {
    const layout = burnChartLayout(under)
    expect(layout.axis).toEqual({ top: 100, ticks: [0, 25, 50, 75, 100] })
    expect(layout.ceiling).toBe(1)
    expectClose(layout.points.map((point) => point.line), [0.3, 0.3, 0.6])
    expectClose(layout.points.map((point) => point.bar), [0.2, 0, 0.3])
    expectClose(layout.points.map((point) => point.progress), [0.1, 0.2, 0.3])
    expect(layout.overBudgetFrom).toBeNull()
  })

  it('extends the axis in steps of 25 up to a 200 percent peak', () => {
    const layout = burnChartLayout(response({ totalBudget: 100000 }, [{ month: '2026-01', spent: 130000 }]))
    expect(layout.axis).toEqual({ top: 150, ticks: [0, 25, 50, 75, 100, 125, 150] })
    expect(layout.ceiling).toBeCloseTo(100 / 150, 9)
    expect(layout.points[0].line).toBeCloseTo(130 / 150, 9)
    expect(layout.points[0].bar).toBeCloseTo(130 / 150, 9)
    const edge = burnChartLayout(response({ totalBudget: 100000 }, [{ month: '2026-01', spent: 200000 }]))
    expect(edge.axis).toEqual({ top: 200, ticks: [0, 25, 50, 75, 100, 125, 150, 175, 200] })
  })

  it('extends the axis in steps of 50 past a 200 percent peak', () => {
    const layout = burnChartLayout(response({ totalBudget: 100000 }, [{ month: '2026-01', spent: 260000 }]))
    expect(layout.axis).toEqual({ top: 300, ticks: [0, 50, 100, 150, 200, 250, 300] })
    expect(layout.ceiling).toBeCloseTo(100 / 300, 9)
    expect(layout.points[0].line).toBeCloseTo(260 / 300, 9)
  })

  it('counts spentBefore towards the overrun, so it can start in the first month', () => {
    const layout = burnChartLayout(
      response({ totalBudget: 100000, spentBefore: 90000 }, [
        { month: '2026-01', spent: 20000 },
        { month: '2026-02', spent: 5000 },
      ]),
    )
    expect(layout.overBudgetFrom).toBe('2026-01')
    expect(layout.axis).toEqual({ top: 125, ticks: [0, 25, 50, 75, 100, 125] })
  })

  it('marks the month the budget ran out', () => {
    const layout = burnChartLayout(
      response({ totalBudget: 200000 }, [
        { month: '2026-01', spent: 100000 },
        { month: '2026-02', spent: 0 },
        { month: '2026-03', spent: 150000 },
      ]),
    )
    expect(layout.overBudgetFrom).toBe('2026-03')
  })

  it('has no bar, line or ceiling without a budget, an axis of 0 to 100 and the progress line', () => {
    const layout = burnChartLayout(
      response({ totalBudget: 0, spentBefore: 10000, taskCount: 4 }, [
        { month: '2026-01', spent: 5000, tasksDone: 1, progressPct: 25 },
        { month: '2026-02', spent: 0, tasksDone: 2, progressPct: 50 },
      ]),
    )
    expect(layout.ceiling).toBeNull()
    expect(layout.axis).toEqual({ top: 100, ticks: [0, 25, 50, 75, 100] })
    expect(layout.points.map((point) => point.bar)).toEqual([null, null])
    expect(layout.points.map((point) => point.line)).toEqual([null, null])
    expect(layout.points.map((point) => point.spentPct)).toEqual([null, null])
    expectClose(layout.points.map((point) => point.progress), [0.25, 0.5])
    expect(layout.points.map((point) => point.cumulative)).toEqual([15000, 15000])
    expect(layout.overBudgetFrom).toBeNull()
    expect(layout.gap).toBeNull()
  })

  it('has no progress line without tasks', () => {
    const layout = burnChartLayout(
      response({ totalBudget: 100000, taskCount: 0 }, [
        { month: '2026-01', spent: 40000 },
        { month: '2026-02', spent: 10000 },
      ]),
    )
    expect(layout.taskCount).toBe(0)
    expect(layout.points.map((point) => point.progress)).toEqual([null, null])
    expect(layout.gap).toBeNull()
    expectClose(layout.points.map((point) => point.line), [0.4, 0.5])
  })

  it('rounds the gap to whole points: spending ahead of the work is positive', () => {
    const layout = burnChartLayout(
      response({ totalBudget: 100000, taskCount: 10 }, [{ month: '2026-01', spent: 60000, progressPct: 45.4 }]),
    )
    expect(layout.gap).toBe(15)
  })

  it('rounds the gap to whole points: work ahead of spending is negative', () => {
    const layout = burnChartLayout(
      response({ totalBudget: 100000, taskCount: 10 }, [{ month: '2026-01', spent: 20000, progressPct: 35.2 }]),
    )
    expect(layout.gap).toBe(-15)
  })

  it('reports a zero gap when spending and progress round to the same point', () => {
    const layout = burnChartLayout(
      response({ totalBudget: 100000, taskCount: 10 }, [{ month: '2026-01', spent: 50000, progressPct: 49.6 }]),
    )
    expect(layout.gap).toBe(0)
  })

  it('takes the gap from the last month that has both values', () => {
    const layout = burnChartLayout(
      response({ totalBudget: 1000000, taskCount: 10 }, [
        { month: '2026-01', spent: 300000, progressPct: 10 },
        { month: '2026-02', spent: 100000, progressPct: null },
      ]),
    )
    expect(layout.gap).toBe(20)
  })

  it('has no division by zero without budget or spend', () => {
    const layout = burnChartLayout(response({ totalBudget: 0 }, [{ month: '2026-01', spent: 0 }]))
    expect(layout.ceiling).toBeNull()
    expect(layout.points[0].cumulative).toBe(0)
    expect(layout.points[0].bar).toBeNull()
  })
})

describe('donutSlices', () => {
  it('keeps the category order, skips empty categories and stacks the shares', () => {
    expect(
      donutSlices([
        { category: 'OTHER', amount: 25 },
        { category: 'MATERIALS', amount: 75 },
        { category: 'LABOR', amount: 0 },
      ]),
    ).toEqual([
      { category: 'MATERIALS', amount: 75, share: 0.75, offset: 0 },
      { category: 'OTHER', amount: 25, share: 0.25, offset: 0.75 },
    ])
  })

  it('is empty when nothing was spent', () => {
    expect(donutSlices([{ category: 'LABOR', amount: 0 }])).toEqual([])
  })
})

describe('org finance access', () => {
  it('requires VIEW_COMPANY_FINANCE company-wide', () => {
    expect(seesOrgFinance(access([{ action: 'VIEW_COMPANY_FINANCE', scope: 'ORGANIZATION' }]))).toBe(true)
    expect(seesOrgFinance(access([{ action: 'VIEW_COMPANY_FINANCE', scope: 'PROJECT' }]))).toBe(false)
    expect(seesOrgFinance(null)).toBe(false)
  })

  it('is not opened by VIEW_BUDGET alone (ADR 0015)', () => {
    expect(seesOrgFinance(access([{ action: 'VIEW_BUDGET', scope: 'ORGANIZATION' }]))).toBe(false)
    expect(seesOrgFinance(seededRoles.SUPERINTENDENT)).toBe(false)
  })

  it('is open to the Owner, the Administrator and Finance', () => {
    expect(seesOrgFinance(seededRoles.OWNER)).toBe(true)
    expect(seesOrgFinance(seededRoles.ADMINISTRATOR)).toBe(true)
    expect(seesOrgFinance(seededRoles.FINANCE)).toBe(true)
  })

  it('lists VIEW_COMPANY_FINANCE among the permission actions', () => {
    expect(permissionActions).toContain('VIEW_COMPANY_FINANCE')
  })

  it('opens the finance dashboard first only with VIEW_COMPANY_FINANCE, otherwise the role landing screen', () => {
    expect(workspaceHomePath(access([{ action: 'VIEW_COMPANY_FINANCE', scope: 'ORGANIZATION' }]))).toBe('/finance')
    expect(workspaceHomePath(access([{ action: 'VIEW_BUDGET', scope: 'ORGANIZATION' }]))).not.toBe('/finance')
    expect(workspaceHomePath(access([{ action: 'VIEW_PROJECT', scope: 'ORGANIZATION' }]))).toBe('/sites')
    expect(workspaceHomePath(access([{ action: 'MANAGE_ACTIVITY', scope: 'OWN' }]))).toBe('/tasks')
  })

  it('sends a Superintendent-like access (VIEW_BUDGET and MANAGE_ACTIVITY at ORGANIZATION) to the sites', () => {
    const superintendent = access([
      { action: 'VIEW_BUDGET', scope: 'ORGANIZATION' },
      { action: 'MANAGE_ACTIVITY', scope: 'ORGANIZATION' },
    ])
    expect(workspaceHomePath(superintendent)).toBe('/sites')
    expect(workspaceHomePath(seededRoles.SUPERINTENDENT)).toBe('/sites')
  })
})

describe('workspaceNavItems finance entry', () => {
  const base = { seesOwnTasks: false, managesMembers: false, managesRoles: false }

  it('lists finance first when the role sees the company finances', () => {
    expect(workspaceNavItems({ ...base, seesFinance: true }).map((item) => item.to)).toEqual([
      '/finance',
      '/sites',
      '/documents',
    ])
  })

  it('leaves the navigation unchanged otherwise', () => {
    expect(workspaceNavItems(base).map((item) => item.key)).toEqual(['sites', 'documents'])
  })
})
