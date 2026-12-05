import { downloadPresigned } from '../../lib/http'
import type { ExcelStore } from '../excel/excelStore'
import { parseInWorker } from '../excel/excelWorkerClient'
import type { DocumentEntry } from './documentFoldersApi'

/** Stable local id so opening the same document again reuses the workbook and its edits. */
export function documentWorkbookId(entryId: string): string {
  return `document-${entryId}`
}

/**
 * Copies a document workbook into the browser's Excel store the first time it is
 * opened and returns the local id the editor route needs. Later opens reuse the
 * stored copy, including any edits made here.
 */
export async function openDocumentWorkbook(
  store: ExcelStore,
  organizationId: string,
  createdBy: string,
  entry: DocumentEntry,
): Promise<string> {
  const id = documentWorkbookId(entry.id)
  const library = await store.tree(organizationId)
  if (library.workbooks.some((workbook) => workbook.id === id)) return id

  const blob = await downloadPresigned(entry.downloadUrl)
  const original = await blob.arrayBuffer()
  const sheets = await parseInWorker(original)
  const now = Date.now()
  await store.put({
    id,
    organizationId,
    folderId: null,
    createdBy,
    name: entry.fileName,
    size: entry.fileSize ?? original.byteLength,
    sheetCount: sheets.length,
    original,
    ops: [],
    dirty: false,
    createdAt: now,
    updatedAt: now,
    exportedAt: null,
  })
  return id
}
