import { describe, expect, it } from 'bun:test'
import { conceptSearchAllowed } from '../../../features/conceptos/conceptosRules'
import { accessOf, seededRoles } from '../../support/seededRoles'

describe('who may search concepts (company-concepts.md §4.1)', () => {
  it('VIEW_PRICES holders and BUILD_FROM_CONCEPTS holders at any scope', () => {
    expect(conceptSearchAllowed(seededRoles.OWNER)).toBe(true)
    expect(conceptSearchAllowed(seededRoles.FINANCE)).toBe(true)
    expect(conceptSearchAllowed(seededRoles.MEMBER)).toBe(true)
    expect(conceptSearchAllowed(seededRoles.SITE_MANAGER)).toBe(true)
    expect(conceptSearchAllowed(accessOf('BUILDER', 'BUILD_FROM_CONCEPTS:PROJECT'))).toBe(true)
  })

  it('nobody else', () => {
    expect(conceptSearchAllowed(seededRoles.RESIDENT)).toBe(false)
    expect(conceptSearchAllowed(seededRoles.WORKER)).toBe(false)
    expect(conceptSearchAllowed(null)).toBe(false)
  })
})
