import { describe, expect, it } from 'bun:test'
import { ApiError } from '../../../lib/http'
import { messages } from '../../../i18n/messages'
import type { ImportRow } from '../../../features/conceptos/companyConceptsApi'
import {
  IMPORT_LIMITS,
  importErrorText,
  importFileIssue,
  importableCount,
  importRowsShown,
  conceptImportPath,
  reasonText,
  templateFileName,
} from '../../../features/conceptos/conceptImportRules'

const en = messages.en
const es = messages.es

describe('file pre-checks (contract §2.3, §7.1)', () => {
  it('accepts .xlsx and .csv in any case, 1 byte to 5 MB', () => {
    expect(importFileIssue({ name: 'conceptos.xlsx', size: 10 })).toBeNull()
    expect(importFileIssue({ name: 'CONCEPTOS.CSV', size: 1 })).toBeNull()
    expect(importFileIssue({ name: 'big.xlsx', size: 5_242_880 })).toBeNull()
  })

  it('refuses other extensions, .xls included', () => {
    expect(importFileIssue({ name: 'old.xls', size: 10 })).toBe('type')
    expect(importFileIssue({ name: 'notes.txt', size: 10 })).toBe('type')
    expect(importFileIssue({ name: 'xlsx', size: 10 })).toBe('type')
  })

  it('refuses an empty file and one over 5 MB', () => {
    expect(importFileIssue({ name: 'empty.csv', size: 0 })).toBe('empty')
    expect(importFileIssue({ name: 'big.xlsx', size: 5_242_881 })).toBe('tooLarge')
  })

  it('states the server limits', () => {
    expect(IMPORT_LIMITS).toEqual({ maxBytes: 5_242_880, maxRows: 5000 })
  })
})

describe('import problem codes in EN and ES (contract §7.2)', () => {
  const problem = (status: number, body: Record<string, unknown> = {}) =>
    new ApiError(status, undefined, typeof body.code === 'string' ? body.code : undefined, body)

  it('maps every file code', () => {
    expect(importErrorText(problem(400, { code: 'IMPORT_FILE_TYPE', allowed: ['xlsx', 'csv'] }), en)).toBe(
      'Use an .xlsx or .csv file.',
    )
    expect(importErrorText(problem(400, { code: 'IMPORT_FILE_TOO_LARGE' }), es)).toBe(
      'El archivo pesa más de 5 MB. Divídelo en archivos más pequeños.',
    )
    expect(importErrorText(problem(413), en)).toBe('The file is over 5 MB. Split it into smaller files.')
    expect(importErrorText(problem(400, { code: 'IMPORT_FILE_UNREADABLE' }), en)).toBe(
      'We could not read this file. Save it again as .xlsx or as UTF-8 .csv.',
    )
    expect(importErrorText(problem(400, { code: 'IMPORT_MISSING_COLUMNS', columns: ['Unidad', 'Codigo'] }), es)).toBe(
      'Faltan columnas: Unidad, Codigo.',
    )
    expect(importErrorText(problem(400, { code: 'IMPORT_EMPTY' }), en)).toBe('The file has no concepts.')
    expect(importErrorText(problem(400, { code: 'IMPORT_TOO_MANY_ROWS', limit: 5000 }), en)).toBe(
      'The file has more than 5,000 rows. Split it into smaller files.',
    )
    expect(importErrorText(problem(409, { code: 'DATA_CONFLICT' }), es)).toBe(
      'Alguien importó al mismo tiempo. Vuelve a ver la vista previa.',
    )
  })

  it('reuses the catalog-unavailable text for 503 and the forbidden text for 403', () => {
    expect(importErrorText(problem(503), en)).toBe(en.insumos.unavailable)
    expect(importErrorText(problem(403, { code: 'FORBIDDEN' }), es)).toBe('Tu rol no puede importar conceptos.')
  })

  it('falls back to a generic message', () => {
    expect(importErrorText(new Error('boom'), en)).toBe(en.conceptos.import.errors.failed)
    expect(importErrorText(problem(500), es)).toBe(es.conceptos.import.errors.failed)
  })
})

describe('row reasons in EN and ES (contract §7.2)', () => {
  const codes = [
    'CODE_REQUIRED',
    'CODE_TOO_LONG',
    'CODE_INVALID',
    'CODE_IN_CATALOG',
    'DESCRIPTION_REQUIRED',
    'DESCRIPTION_TOO_LONG',
    'UNIT_REQUIRED',
    'UNIT_TOO_LONG',
    'PRICE_INVALID',
    'GROUP_INVALID',
  ]

  it('has a text for every reason in both languages', () => {
    for (const code of codes) {
      expect(reasonText({ code }, en)).not.toBe(en.conceptos.import.reasons.unknown)
      expect(reasonText({ code }, es)).not.toBe(es.conceptos.import.reasons.unknown)
    }
    expect(reasonText({ code: 'GROUP_INVALID' }, en)).toBe('Group must be three digits, such as 103')
    expect(reasonText({ code: 'CODE_IN_CATALOG' }, es)).toBe('Este código ya está en el catálogo de referencia')
  })

  it('names the other rows of a repeated code', () => {
    expect(reasonText({ code: 'CODE_REPEATED', rows: [5, 7] }, en)).toBe('Code repeated in rows 5, 7')
    expect(reasonText({ code: 'CODE_REPEATED', rows: [40] }, es)).toBe('Código repetido en las filas 40')
  })

  it('shows a generic text for a reason it does not know', () => {
    expect(reasonText({ code: 'SOMETHING_NEW' }, en)).toBe(en.conceptos.import.reasons.unknown)
  })
})

describe('report table', () => {
  const row = (n: number, outcome: ImportRow['outcome']): ImportRow => ({
    row: n,
    codigo: `C-${n}`,
    descripcion: 'x',
    unidad: 'M2',
    grupo: null,
    precioUnitario: null,
    outcome,
    reasons: outcome === 'REJECTED' ? [{ code: 'CODE_REQUIRED' }] : [],
  })
  const rows = [row(2, 'CREATE'), row(3, 'REJECTED'), row(4, 'SKIP'), row(5, 'UPDATE'), row(6, 'REJECTED')]

  it('shows the rejected rows first, then the rest, each in row order', () => {
    expect(importRowsShown(rows, 'ALL').map((r) => r.row)).toEqual([3, 6, 2, 4, 5])
  })

  it('filters by outcome', () => {
    expect(importRowsShown(rows, 'SKIP').map((r) => r.row)).toEqual([4])
    expect(importRowsShown(rows, 'REJECTED').map((r) => r.row)).toEqual([3, 6])
  })

  it('counts what a confirm would create or update', () => {
    expect(importableCount({ create: 1150, update: 3, skip: 40, rejected: 14 })).toBe(1153)
    expect(importableCount({ create: 0, update: 0, skip: 2, rejected: 1 })).toBe(0)
  })
})

describe('template file name', () => {
  it('follows the language and the format', () => {
    expect(templateFileName('xlsx', 'es')).toBe('conceptos-plantilla.xlsx')
    expect(templateFileName('xlsx', 'en')).toBe('concepts-template.xlsx')
    expect(templateFileName('csv', 'es')).toBe('conceptos-plantilla.csv')
  })
})

describe('import page path', () => {
  it('carries returnTo in the query', () => {
    expect(conceptImportPath('p-1', '/sites/p-1?tab=conceptos')).toBe(
      '/sites/p-1/conceptos/import?returnTo=%2Fsites%2Fp-1%3Ftab%3Dconceptos',
    )
  })
})
