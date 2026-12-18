import { describe, expect, it } from 'bun:test'
import { ApiError } from '../../../lib/http'
import { messages } from '../../../i18n/messages'
import type { Concepto } from '../../../features/conceptos/conceptosApi'
import { seededRoles } from '../../support/seededRoles'
import {
  SELECTION_LIMIT,
  addConcept,
  budgetState,
  canBuildFromConcepts,
  changeQuantity,
  conceptSelectionPath,
  groupSelection,
  isFull,
  removeConcept,
  selectionBody,
  selectionCreatedText,
  selectionErrorText,
  selectionIssues,
  selectionQuantity,
  subpartidaName,
  type SelectedConcept,
} from '../../../features/conceptSelection/conceptSelectionRules'

const en = messages.en
const es = messages.es
const money = (amount: number) => `$${amount.toFixed(2)}`

function concepto(codigo: string, grupo: string | null): Concepto {
  return {
    codigo,
    descripcion: `Concept ${codigo}`,
    unidad: 'M2',
    grupo,
    lineCount: 0,
    priceMode: 'ANALYSIS',
    price: null,
    priceSource: 'NONE',
    source: 'CATALOG',
  }
}

/** Added in this order: the request order the server keeps inside each Subpartida. */
function picked(): SelectedConcept[] {
  return [
    concepto('11403-C-56 S/L', '114'),
    concepto('A-7', null),
    concepto('10301-001', '103'),
    concepto('B-2', null),
    concepto('10302-001', '103'),
  ].reduce<SelectedConcept[]>((items, item) => addConcept(items, item), [])
}

describe('adding, removing and quantities', () => {
  it('adds with quantity 1 and keeps the order of adding', () => {
    const items = picked()
    expect(items.map((item) => item.codigo)).toEqual(['11403-C-56 S/L', 'A-7', '10301-001', 'B-2', '10302-001'])
    expect(items.every((item) => item.quantity === '1')).toBe(true)
  })

  it('never adds the same code twice', () => {
    const items = picked()
    expect(addConcept(items, concepto('A-7', null))).toBe(items)
  })

  it('holds at most 200 concepts', () => {
    let items: SelectedConcept[] = []
    for (let n = 0; n < SELECTION_LIMIT; n++) items = addConcept(items, concepto(`C-${n}`, null))
    expect(items).toHaveLength(200)
    expect(isFull(items)).toBe(true)
    expect(addConcept(items, concepto('C-200', null))).toBe(items)
    expect(isFull(removeConcept(items, 'C-0'))).toBe(false)
  })

  it('changes one quantity and removes one concept', () => {
    const items = changeQuantity(picked(), 'A-7', '3.5')
    expect(items.find((item) => item.codigo === 'A-7')?.quantity).toBe('3.5')
    expect(removeConcept(items, 'A-7').map((item) => item.codigo)).not.toContain('A-7')
  })

  it('reads a quantity: greater than 0, up to 12 integer digits and 6 decimals', () => {
    expect(selectionQuantity('1')).toBe(1)
    expect(selectionQuantity(' 120.5 ')).toBe(120.5)
    expect(selectionQuantity('0.000001')).toBe(0.000001)
    expect(selectionQuantity('0')).toBeNull()
    expect(selectionQuantity('-1')).toBeNull()
    expect(selectionQuantity('1.1234567')).toBeNull()
    expect(selectionQuantity('1234567890123')).toBeNull()
    expect(selectionQuantity('abc')).toBeNull()
    expect(selectionQuantity('')).toBeNull()
  })
})

describe('groupSelection (contract §5.3)', () => {
  it('orders Groups ascending, Ungrouped last, request order inside', () => {
    const groups = groupSelection(picked())
    expect(groups.map((group) => group.grupo)).toEqual(['103', '114', null])
    expect(groups[0].items.map((item) => item.codigo)).toEqual(['10301-001', '10302-001'])
    expect(groups[2].items.map((item) => item.codigo)).toEqual(['A-7', 'B-2'])
  })

  it('is empty for an empty selection', () => {
    expect(groupSelection([])).toEqual([])
  })

  it('names a Subpartida by its Group code, or Ungrouped in the current language', () => {
    expect(subpartidaName('103', {}, en)).toBe('103')
    expect(subpartidaName(null, {}, en)).toBe('Ungrouped')
    expect(subpartidaName(null, {}, es)).toBe('Sin grupo')
    expect(subpartidaName('103', { '103': 'Preliminares' }, en)).toBe('Preliminares')
  })
})

describe('selectionBody', () => {
  it('sends every code with its quantity and every visible Subpartida name', () => {
    const items = changeQuantity(picked(), '10301-001', '120.5')
    expect(selectionBody(items, { '103': '  Preliminares ' }, es)).toEqual({
      items: [
        { conceptoCodigo: '11403-C-56 S/L', quantity: 1 },
        { conceptoCodigo: 'A-7', quantity: 1 },
        { conceptoCodigo: '10301-001', quantity: 120.5 },
        { conceptoCodigo: 'B-2', quantity: 1 },
        { conceptoCodigo: '10302-001', quantity: 1 },
      ],
      subpartidas: [
        { grupo: '103', name: 'Preliminares' },
        { grupo: '114', name: '114' },
        { grupo: null, name: 'Sin grupo' },
      ],
    })
  })

  it('sends Ungrouped in English for an English user', () => {
    expect(selectionBody(picked(), {}, en)?.subpartidas.at(-1)).toEqual({ grupo: null, name: 'Ungrouped' })
  })

  it('sends no names for Groups no longer in the selection', () => {
    const items = [concepto('10301-001', '103')].reduce<SelectedConcept[]>((list, item) => addConcept(list, item), [])
    expect(selectionBody(items, { '114': 'Gone' }, en)?.subpartidas).toEqual([{ grupo: '103', name: '103' }])
  })

  it('is null while a quantity or a name is invalid, and says which', () => {
    const items = changeQuantity(picked(), 'A-7', '0')
    expect(selectionBody(items, {}, en)).toBeNull()
    const issues = selectionIssues(items, { '103': '   ', '114': 'x'.repeat(161) }, en)
    expect(Object.keys(issues.quantities)).toEqual(['A-7'])
    expect(Object.keys(issues.names).sort()).toEqual(['103', '114'])
    expect(selectionIssues(picked(), { '103': 'x'.repeat(160) }, en)).toEqual({ quantities: {}, names: {} })
  })

  it('is null for an empty selection', () => {
    expect(selectionBody([], {}, en)).toBeNull()
  })
})

describe('budget state of a preview (contract §5.4)', () => {
  it('reads no budget, fits and over', () => {
    expect(budgetState({ partidaBudget: null, fits: false })).toBe('noBudget')
    expect(budgetState({ partidaBudget: 10000, fits: true })).toBe('fits')
    expect(budgetState({ partidaBudget: 10000, fits: false })).toBe('over')
  })
})

describe('selection errors in EN and ES (contract §7.2)', () => {
  const problem = (status: number, body: Record<string, unknown> = {}) =>
    new ApiError(status, undefined, typeof body.code === 'string' ? body.code : undefined, body)

  it('maps the selection codes', () => {
    expect(selectionErrorText(problem(400, { code: 'DUPLICATE_SELECTION_CONCEPT', conceptoCodigo: 'K1' }), en, money)).toBe(
      'This concept is already in the selection.',
    )
    expect(
      selectionErrorText(
        problem(400, { code: 'UNKNOWN_CONCEPTO', conceptoCodigo: 'K9', conceptoCodigos: ['K9', 'Z-1'] }),
        es,
        money,
      ),
    ).toBe('Estos conceptos ya no existen: K9, Z-1. Quítalos y revisa de nuevo.')
    expect(selectionErrorText(problem(400, { code: 'UNKNOWN_CONCEPTO', conceptoCodigo: 'K9' }), en, money)).toBe(
      'These concepts no longer exist: K9. Remove them and review again.',
    )
    expect(selectionErrorText(problem(400, { code: 'BUDGET_PARENT_MISSING' }), en, money)).toBe(en.selection.noBudget)
  })

  it('reuses the task concept budget text for BUDGET_EXCEEDED', () => {
    const text = selectionErrorText(problem(400, { code: 'BUDGET_EXCEEDED', available: 500, shortfall: 609 }), en, money)
    expect(text).toContain('$609.00')
    expect(text).toContain('$500.00')
  })

  it('maps the statuses', () => {
    expect(selectionErrorText(problem(403, { code: 'FORBIDDEN' }), es, money)).toBe(es.selection.forbidden)
    expect(selectionErrorText(problem(503), en, money)).toBe(en.insumos.unavailable)
    expect(selectionErrorText(problem(400, { code: 'VALIDATION_FAILED' }), en, money)).toBe(en.selection.errors.invalid)
    expect(selectionErrorText(problem(404), en, money)).toBe(en.selection.errors.notFound)
    expect(selectionErrorText(new Error('x'), en, money)).toBe(en.selection.errors.failed)
  })
})

describe('who builds from concepts (ADR 0022)', () => {
  it('Owner and Administrator everywhere, Site Manager on their Sites, nobody else', () => {
    expect(canBuildFromConcepts(seededRoles.OWNER, 'p-1', true)).toBe(true)
    expect(canBuildFromConcepts(seededRoles.ADMINISTRATOR, 'p-1', false)).toBe(true)
    expect(canBuildFromConcepts(seededRoles.SITE_MANAGER, 'p-1', true)).toBe(true)
    expect(canBuildFromConcepts(seededRoles.SITE_MANAGER, 'p-1', false)).toBe(false)
    for (const role of ['FINANCE', 'MEMBER', 'SUPERINTENDENT', 'RESIDENT', 'WORKER'] as const) {
      expect(canBuildFromConcepts(seededRoles[role], 'p-1', true)).toBe(false)
    }
  })
})

describe('notices and routes', () => {
  it('says how many tasks and Subpartidas were added', () => {
    expect(selectionCreatedText({ taskCount: 5, subpartidaCount: 3 }, en)).toBe('5 tasks added in 3 Subpartidas.')
    expect(selectionCreatedText({ taskCount: 5, subpartidaCount: 3 }, es)).toBe('Se agregaron 5 tareas en 3 subpartidas.')
  })

  it('builds the selection page path with returnTo', () => {
    expect(conceptSelectionPath('p 1', 'g-1', '/sites/p-1/phases/g-1?x=1')).toBe(
      '/sites/p%201/phases/g-1/concept-selection?returnTo=%2Fsites%2Fp-1%2Fphases%2Fg-1%3Fx%3D1',
    )
  })
})
