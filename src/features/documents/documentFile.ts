/** Largest document the browser lets through; the backend sets no limit of its own. */
export const MAX_DOCUMENT_BYTES = 50 * 1024 * 1024

/**
 * PDF, images, Office files and CAD drawings. Checked by extension because CAD files and some
 * Office files often arrive without a MIME type.
 */
export const DOCUMENT_EXTENSIONS = [
  'pdf',
  'jpg',
  'jpeg',
  'png',
  'webp',
  'heic',
  'doc',
  'docx',
  'xls',
  'xlsx',
  'ppt',
  'pptx',
  'dwg',
  'dxf',
] as const

/** The file input's `accept` list. */
export const DOCUMENT_ACCEPT = DOCUMENT_EXTENSIONS.map((extension) => `.${extension}`).join(',')

export type DocumentFileIssue = 'fileType' | 'tooLarge' | 'empty'

export function documentFileIssue(file: { name: string; size: number }): DocumentFileIssue | null {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  if (!file.name.includes('.') || !(DOCUMENT_EXTENSIONS as readonly string[]).includes(extension)) return 'fileType'
  if (file.size === 0) return 'empty'
  if (file.size > MAX_DOCUMENT_BYTES) return 'tooLarge'
  return null
}

/**
 * The logbook is a standard folder seeded for every site. Only workbooks inside
 * it open in the Excel editor; the rest stay downloadable documents.
 */
export function isLogbookFolder(folder: { nameEn: string; nameEs: string; standard: boolean }): boolean {
  return folder.standard && (folder.nameEn === 'Logbook' || folder.nameEs === 'Bitácora')
}

/**
 * The Excel editor reads OOXML `.xlsx`. Some uploads keep a second, misleading
 * extension (`lista.xlsx.xls`, usually from a Windows save dialog) while their
 * bytes are still OOXML, so the workbook extension may be followed by more
 * extensions. A real legacy `.xls` stays a download: the editor cannot read the
 * old binary format.
 */
export function isWorkbookFile(file: { fileName: string }): boolean {
  return /\.xlsx(?:\.[a-z0-9]+)*$/i.test(file.fileName)
}
