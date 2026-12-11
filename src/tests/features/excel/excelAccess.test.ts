import { describe, expect, it } from 'bun:test'
import type { MyAccess } from '../../../features/permissions/can'
import { seesWorkbooks } from '../../../features/excel/excelAccess'

function access(permissions: MyAccess['permissions']): MyAccess {
  return { membershipId: 'm1', role: { code: 'FINANCE', name: 'Finance' }, permissions }
}

describe('seesWorkbooks', () => {
  it('allows VIEW_BUDGET at organization scope', () => {
    expect(seesWorkbooks(access([{ action: 'VIEW_BUDGET', scope: 'ORGANIZATION' }]))).toBe(true)
  })

  it('stays on VIEW_BUDGET: it does not need VIEW_COMPANY_FINANCE (ADR 0015)', () => {
    expect(seesWorkbooks(access([{ action: 'VIEW_BUDGET', scope: 'ORGANIZATION' }]))).toBe(true)
    expect(seesWorkbooks(access([{ action: 'VIEW_COMPANY_FINANCE', scope: 'ORGANIZATION' }]))).toBe(false)
  })

  it('denies VIEW_BUDGET at project scope, other permissions and null access', () => {
    expect(seesWorkbooks(access([{ action: 'VIEW_BUDGET', scope: 'PROJECT' }]))).toBe(false)
    expect(seesWorkbooks(access([{ action: 'VIEW_PRICES', scope: 'ORGANIZATION' }]))).toBe(false)
    expect(seesWorkbooks(null)).toBe(false)
  })
})
