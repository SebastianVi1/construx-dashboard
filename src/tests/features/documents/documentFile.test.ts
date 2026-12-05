import { describe, expect, test } from 'bun:test'
import { documentFileIssue, isLogbookFolder, isWorkbookFile, MAX_DOCUMENT_BYTES } from '../../../features/documents/documentFile'

describe('document file', () => {
  test('takes PDF, images, Office and CAD files whatever the case of the extension', () => {
    for (const name of ['contrato.pdf', 'foto.JPG', 'presupuesto.xlsx', 'plano.dwg', 'corte.DXF', 'minuta.docx']) {
      expect(documentFileIssue({ name, size: 1000 })).toBeNull()
    }
  })

  test('rejects other types, empty files and files over 50 MB', () => {
    expect(documentFileIssue({ name: 'setup.exe', size: 1000 })).toBe('fileType')
    expect(documentFileIssue({ name: 'README', size: 1000 })).toBe('fileType')
    expect(documentFileIssue({ name: 'vacio.pdf', size: 0 })).toBe('empty')
    expect(documentFileIssue({ name: 'grande.pdf', size: MAX_DOCUMENT_BYTES + 1 })).toBe('tooLarge')
    expect(documentFileIssue({ name: 'justo.pdf', size: MAX_DOCUMENT_BYTES })).toBeNull()
  })
})

describe('document workbook helpers', () => {
  test('recognises only the standard logbook folder', () => {
    expect(isLogbookFolder({ nameEn: 'Logbook', nameEs: 'Bitácora', standard: true })).toBe(true)
    expect(isLogbookFolder({ nameEn: 'Reports', nameEs: 'Reportes', standard: true })).toBe(false)
    // A custom folder that someone happens to name Bitácora is not the standard logbook.
    expect(isLogbookFolder({ nameEn: 'Bitácora', nameEs: 'Bitácora', standard: false })).toBe(false)
  })

  test('opens .xlsx files in the Excel editor, even with a second extension', () => {
    expect(isWorkbookFile({ fileName: 'bitacora.xlsx' })).toBe(true)
    expect(isWorkbookFile({ fileName: 'BITACORA.XLSX' })).toBe(true)
    // Windows saves can leave the workbook extension followed by a misleading one.
    expect(isWorkbookFile({ fileName: 'Lista-de-clientes.xlsx.xls' })).toBe(true)
    expect(isWorkbookFile({ fileName: 'bitacora.xlsx.bak' })).toBe(true)
    expect(isWorkbookFile({ fileName: 'bitacora.xls' })).toBe(false)
    expect(isWorkbookFile({ fileName: 'bitacora.csv' })).toBe(false)
  })
})
