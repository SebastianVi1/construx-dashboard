import { formatMessage, type Locale, type Messages } from '../../i18n'
import { ApiError } from '../../lib/http'
import type { ImportOutcome, ImportReason, ImportReport, ImportRow, TemplateFormat } from './companyConceptsApi'

/** The server's limits for one file (contract §2.3); the row limit is checked only by the server. */
export const IMPORT_LIMITS = { maxBytes: 5_242_880, maxRows: 5000 } as const

/** Thousands with a comma in both languages, as the contract writes "5,000". */
const grouped = (value: number) => value.toLocaleString('en-US')

export type ImportFileIssue = 'type' | 'empty' | 'tooLarge'

/** What the server would refuse before reading the file: its extension or its size. Null when it may be sent. */
export function importFileIssue(file: Pick<File, 'name' | 'size'>): ImportFileIssue | null {
  if (!/.\.(xlsx|csv)$/i.test(file.name)) return 'type'
  if (file.size === 0) return 'empty'
  return file.size > IMPORT_LIMITS.maxBytes ? 'tooLarge' : null
}

/** The bilingual text of a local file issue, the same words the server's codes get. */
export function importFileIssueText(issue: ImportFileIssue, messages: Messages): string {
  const t = messages.conceptos.import.errors
  if (issue === 'type') return t.IMPORT_FILE_TYPE
  if (issue === 'empty') return t.IMPORT_EMPTY
  return t.IMPORT_FILE_TOO_LARGE
}

/** The array of strings a problem property holds, or an empty list. */
function problemStrings(error: ApiError, name: string): string[] {
  const value = error.problem[name]
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

/**
 * The bilingual message for a failed template, preview or confirm: the problem `code` first (contract §6), then the
 * status (413 is the gateway's size limit and has no code; 503 reuses the "catalog unavailable" text).
 */
export function importErrorText(error: unknown, messages: Messages): string {
  const t = messages.conceptos.import
  if (!(error instanceof ApiError)) return t.errors.failed
  switch (error.code) {
    case 'IMPORT_FILE_TYPE':
    case 'IMPORT_FILE_TOO_LARGE':
    case 'IMPORT_FILE_UNREADABLE':
    case 'IMPORT_EMPTY':
    case 'DATA_CONFLICT':
      return t.errors[error.code]
    case 'IMPORT_MISSING_COLUMNS':
      return formatMessage(t.errors.IMPORT_MISSING_COLUMNS, { columns: problemStrings(error, 'columns').join(', ') })
    case 'IMPORT_TOO_MANY_ROWS':
      return formatMessage(t.errors.IMPORT_TOO_MANY_ROWS, {
        limit: grouped(error.problemNumber('limit') ?? IMPORT_LIMITS.maxRows),
      })
  }
  if (error.status === 413) return t.errors.IMPORT_FILE_TOO_LARGE
  if (error.status === 503) return messages.insumos.unavailable
  if (error.status === 403) return t.forbidden
  if (error.status === 409) return t.errors.DATA_CONFLICT
  return t.errors.failed
}

type ReasonCode = Exclude<keyof Messages['conceptos']['import']['reasons'], 'unknown'>

function isReasonCode(code: string, messages: Messages): code is ReasonCode {
  return code !== 'unknown' && Object.hasOwn(messages.conceptos.import.reasons, code)
}

/** The bilingual text of one row reason; `CODE_REPEATED` names the other rows. */
export function reasonText(reason: ImportReason, messages: Messages): string {
  const t = messages.conceptos.import.reasons
  if (!isReasonCode(reason.code, messages)) return t.unknown
  if (reason.code === 'CODE_REPEATED') return formatMessage(t.CODE_REPEATED, { rows: (reason.rows ?? []).join(', ') })
  return t[reason.code]
}

export type RowFilter = 'ALL' | ImportOutcome

/** The rows a filter shows: rejected rows first (they need the user's attention), then the rest, each in row order. */
export function importRowsShown(rows: readonly ImportRow[], filter: RowFilter): ImportRow[] {
  const kept = filter === 'ALL' ? rows : rows.filter((row) => row.outcome === filter)
  const rank = (row: ImportRow) => (row.outcome === 'REJECTED' ? 0 : 1)
  return kept.toSorted((a, b) => rank(a) - rank(b) || a.row - b.row)
}

/** How many concepts a confirm would create or update. */
export function importableCount(counts: ImportReport['counts']): number {
  return counts.create + counts.update
}

/** The name the downloaded template is saved under, as the server names it (contract §2.2). */
export function templateFileName(format: TemplateFormat, locale: Locale): string {
  return `${locale === 'es' ? 'conceptos-plantilla' : 'concepts-template'}.${format}`
}

/** The import page of a Site's Concepts tab; `returnTo` is where its back link goes. */
export function conceptImportPath(siteId: string, returnTo: string): string {
  return `/sites/${encodeURIComponent(siteId)}/conceptos/import?${new URLSearchParams({ returnTo })}`
}
