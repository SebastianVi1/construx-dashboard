import { z } from 'zod'
import { organizationPath } from '../../lib/apiPaths'
import { ApiError, deleteJson, getBlob, sendWithCsrf } from '../../lib/http'

/**
 * A company's own concepts and their spreadsheet import (`construx/docs/company-concepts.md` §2). The import is
 * stateless: the preview and the confirm both upload the file, and the confirm report is the truth. Codes never go in
 * a path: delete sends `codigo` in the query string.
 */

/** What to do with a row whose code the company already has. */
export const importModeSchema = z.enum(['SKIP_EXISTING', 'UPDATE_EXISTING'])

export type ImportMode = z.infer<typeof importModeSchema>

export const importOutcomeSchema = z.enum(['CREATE', 'UPDATE', 'SKIP', 'REJECTED'])

export type ImportOutcome = z.infer<typeof importOutcomeSchema>

/** Why a row was rejected; `CODE_REPEATED` names the other rows with the same code. */
const importReasonSchema = z.object({
  code: z.string(),
  rows: z.array(z.number().int()).optional(),
})

export type ImportReason = z.infer<typeof importReasonSchema>

/** One spreadsheet row (header = row 1) with its cleaned values; a value that could not be read is null. */
const importRowSchema = z.object({
  row: z.number().int(),
  codigo: z.string().nullable(),
  descripcion: z.string().nullable(),
  unidad: z.string().nullable(),
  grupo: z.string().nullable(),
  precioUnitario: z.number().nullable(),
  outcome: importOutcomeSchema,
  reasons: z.array(importReasonSchema),
})

export type ImportRow = z.infer<typeof importRowSchema>

/**
 * `ImportReport`, the answer of both the preview (`applied: false`) and the confirm (`applied: true`). `counts` cover
 * every row; `rows` holds every rejected row and up to 100 of each other outcome (`rowsTruncated`).
 */
export const importReportSchema = z.object({
  fileName: z.string(),
  mode: importModeSchema,
  applied: z.boolean(),
  rowCount: z.number().int(),
  counts: z.object({
    create: z.number().int(),
    update: z.number().int(),
    skip: z.number().int(),
    rejected: z.number().int(),
  }),
  withPrice: z.number().int(),
  rows: z.array(importRowSchema),
  rowsTruncated: z.boolean(),
})

export type ImportReport = z.infer<typeof importReportSchema>

export type TemplateFormat = 'xlsx' | 'csv'

export type TemplateLang = 'en' | 'es'

function companyConceptsPath(organizationId: string): string {
  return `${organizationPath(organizationId)}/company-concepts`
}

/** The empty spreadsheet to fill: header row and, in `.xlsx`, an instructions sheet in `lang`. */
export function downloadTemplate(organizationId: string, format: TemplateFormat, lang: TemplateLang): Promise<Blob> {
  const query = new URLSearchParams({ format, lang })
  return getBlob(`${companyConceptsPath(organizationId)}/import/template?${query}`)
}

function importBody(file: File, mode: ImportMode): FormData {
  const body = new FormData()
  body.append('file', file, file.name)
  body.append('mode', mode)
  return body
}

async function sendImport(path: string, file: File, mode: ImportMode): Promise<ImportReport> {
  const data = await sendWithCsrf('post', path, importBody(file, mode), 200)
  const parsed = importReportSchema.safeParse(data)
  if (!parsed.success) throw new ApiError(200)
  return parsed.data
}

/** Read and classify the file; writes nothing. */
export function previewImport(organizationId: string, file: File, mode: ImportMode): Promise<ImportReport> {
  return sendImport(`${companyConceptsPath(organizationId)}/import/preview`, file, mode)
}

/** Read the file again and apply its valid rows in one transaction. */
export function confirmImport(organizationId: string, file: File, mode: ImportMode): Promise<ImportReport> {
  return sendImport(`${companyConceptsPath(organizationId)}/import`, file, mode)
}

/** Remove one Company concept with its price and analysis; tasks that copied it keep their values. */
export function deleteCompanyConcept(organizationId: string, codigo: string): Promise<void> {
  return deleteJson(`${companyConceptsPath(organizationId)}?${new URLSearchParams({ codigo })}`)
}
