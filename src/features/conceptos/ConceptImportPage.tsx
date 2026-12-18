import { useEffect, useId, useState } from 'react'
import { useParams, useSearchParams } from 'react-router'
import { FilterTabs } from '../../components/filter'
import { BackLink, Notice, SkeletonForm } from '../../components/page'
import { useCurrency } from '../../currency'
import { formatMessage, useLocale } from '../../i18n'
import { useCurrentOrganization } from '../organizations/organizations-context'
import { usePermissions } from '../permissions'
import { siteSectionUrl } from '../sites/siteNavigation'
import { safeReturnTo } from '../tasks/taskFormRoute'
import {
  confirmImport,
  downloadTemplate,
  previewImport,
  type ImportMode,
  type ImportReport,
  type TemplateFormat,
} from './companyConceptsApi'
import {
  importableCount,
  importErrorText,
  importFileIssue,
  importFileIssueText,
  importRowsShown,
  reasonText,
  templateFileName,
  type RowFilter,
} from './conceptImportRules'
import { conceptosAccess } from './conceptosRules'
import './conceptos.css'

/**
 * Import a company's own concepts from a spreadsheet (company-concepts.md §2, §7.1): template, file and mode, preview,
 * then confirm with the same file. MANAGE_PRICES only; the server checks it again before reading the file.
 */
export function ConceptImportPage() {
  const { siteId } = useParams()
  const organization = useCurrentOrganization()
  const { messages: m } = useLocale()
  const t = m.conceptos.import
  const [searchParams] = useSearchParams()
  const { status, can } = usePermissions()

  useEffect(() => {
    document.title = `${t.title} | Construx`
  }, [t.title])

  if (!siteId) return null
  const returnTo = safeReturnTo(searchParams.get('returnTo'), siteSectionUrl(siteId, 'conceptos'))
  const allowed = conceptosAccess((action) => can(action)).edit

  return (
    <div className="page concept-import">
      <BackLink to={returnTo}>{t.back}</BackLink>
      <header className="page-header">
        <div className="page-header__text">
          <h1>{t.title}</h1>
          <p>{t.intro}</p>
        </div>
      </header>
      {status === 'loading' || status === 'idle' ? (
        <SkeletonForm fields={3} />
      ) : !allowed ? (
        <Notice tone="error">{t.forbidden}</Notice>
      ) : (
        <ImportFlow key={organization.id} organizationId={organization.id} returnTo={returnTo} />
      )}
    </div>
  )
}

type Busy = 'idle' | 'previewing' | 'confirming'

function ImportFlow({ organizationId, returnTo }: { organizationId: string; returnTo: string }) {
  const { messages: m, locale } = useLocale()
  const t = m.conceptos.import
  const fileId = useId()
  const fileErrorId = useId()
  const modeName = useId()
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [inputKey, setInputKey] = useState(0)
  const [mode, setMode] = useState<ImportMode>('SKIP_EXISTING')
  const [busy, setBusy] = useState<Busy>('idle')
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<ImportReport | null>(null)
  const [done, setDone] = useState<ImportReport | null>(null)
  const [templateError, setTemplateError] = useState<string | null>(null)

  /** A new file or mode makes the preview stale: the user previews again before importing. */
  function choose(next: File | null) {
    setFile(next)
    setPreview(null)
    setDone(null)
    setError(null)
    const issue = next ? importFileIssue(next) : null
    setFileError(issue ? importFileIssueText(issue, m) : null)
  }

  function chooseMode(next: ImportMode) {
    setMode(next)
    setPreview(null)
    setError(null)
  }

  async function saveTemplate(format: TemplateFormat) {
    setTemplateError(null)
    try {
      const blob = await downloadTemplate(organizationId, format, locale)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = templateFileName(format, locale)
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch {
      setTemplateError(t.templateError)
    }
  }

  async function runPreview() {
    if (!file) {
      setFileError(t.fileRequired)
      return
    }
    const issue = importFileIssue(file)
    if (issue) {
      setFileError(importFileIssueText(issue, m))
      return
    }
    setBusy('previewing')
    setError(null)
    try {
      setPreview(await previewImport(organizationId, file, mode))
    } catch (caught) {
      setError(importErrorText(caught, m))
    } finally {
      setBusy('idle')
    }
  }

  async function runImport() {
    if (!file) return
    setBusy('confirming')
    setError(null)
    try {
      setDone(await confirmImport(organizationId, file, mode))
      setPreview(null)
    } catch (caught) {
      setError(importErrorText(caught, m))
      // A conflict means the list changed since the preview: it must be run again.
      setPreview(null)
    } finally {
      setBusy('idle')
    }
  }

  function startOver() {
    setInputKey((key) => key + 1)
    choose(null)
  }

  if (done) {
    return (
      <section className="page-section concept-import__step" aria-labelledby="concept-import-done">
        <h2 id="concept-import-done" className="visually-hidden">
          {t.stepReview}
        </h2>
        <Notice tone="success">
          {formatMessage(t.done, {
            create: done.counts.create,
            update: done.counts.update,
            skip: done.counts.skip,
            rejected: done.counts.rejected,
          })}
        </Notice>
        <ReportRows key={`done:${done.fileName}`} report={done} />
        <div className="button-row">
          <button type="button" className="button" onClick={startOver}>
            {t.another}
          </button>
          <BackLink to={returnTo}>{t.back}</BackLink>
        </div>
      </section>
    )
  }

  const importable = preview ? importableCount(preview.counts) : 0
  const locked = busy !== 'idle'

  return (
    <>
      <section className="page-section concept-import__step" aria-labelledby="concept-import-template">
        <h2 id="concept-import-template">
          <span className="concept-import__number data-mono">1</span>
          {t.stepTemplate}
        </h2>
        <p className="cell-muted">{t.columnsHint}</p>
        <div className="button-row">
          <button type="button" className="button button--small" onClick={() => void saveTemplate('xlsx')}>
            {t.templateXlsx}
          </button>
          <button type="button" className="button button--small" onClick={() => void saveTemplate('csv')}>
            {t.templateCsv}
          </button>
        </div>
        {templateError ? <Notice tone="error">{templateError}</Notice> : null}
      </section>

      <section className="page-section concept-import__step" aria-labelledby="concept-import-file">
        <h2 id="concept-import-file">
          <span className="concept-import__number data-mono">2</span>
          {t.stepFile}
        </h2>
        <div className="form-field" data-state={fileError ? 'invalid' : 'idle'}>
          <label className="form-field__label" htmlFor={fileId}>
            {t.fileLabel}
          </label>
          <input
            key={inputKey}
            id={fileId}
            type="file"
            className="concept-import__file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            disabled={locked}
            aria-invalid={Boolean(fileError)}
            aria-describedby={fileError ? fileErrorId : undefined}
            onChange={(event) => choose(event.target.files?.[0] ?? null)}
          />
          {fileError ? (
            <p id={fileErrorId} className="form-field__error" role="alert">
              {fileError}
            </p>
          ) : null}
        </div>
        <fieldset className="concept-import__modes" disabled={locked}>
          <legend className="form-field__label">{t.existingLabel}</legend>
          {(
            [
              ['SKIP_EXISTING', t.existingSkip],
              ['UPDATE_EXISTING', t.existingUpdate],
            ] as const
          ).map(([value, label]) => (
            <label key={value} className="concept-import__mode" data-checked={mode === value}>
              <input
                type="radio"
                name={modeName}
                value={value}
                checked={mode === value}
                onChange={() => chooseMode(value)}
              />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
        <div className="button-row">
          <button
            type="button"
            className={preview ? 'button' : 'button button--primary'}
            disabled={locked}
            aria-busy={busy === 'previewing'}
            onClick={() => void runPreview()}
          >
            {busy === 'previewing' ? t.previewing : t.preview}
          </button>
        </div>
        {error && !preview ? <Notice tone="error">{error}</Notice> : null}
      </section>

      {preview ? (
        <section className="page-section concept-import__step" aria-labelledby="concept-import-review">
          <h2 id="concept-import-review">
            <span className="concept-import__number data-mono">3</span>
            {t.stepReview}
          </h2>
          <p className="concept-import__counts" role="status">
            {formatMessage(t.counts, {
              create: preview.counts.create,
              update: preview.counts.update,
              skip: preview.counts.skip,
              rejected: preview.counts.rejected,
            })}
            {preview.withPrice > 0 ? ` ${formatMessage(t.withPrice, { count: preview.withPrice })}` : null}
          </p>
          <ReportRows key={`preview:${preview.fileName}:${preview.mode}`} report={preview} />
          {error ? <Notice tone="error">{error}</Notice> : null}
          {importable === 0 ? (
            <Notice>{t.nothingToImport}</Notice>
          ) : (
            <div className="button-row">
              <button
                type="button"
                className="button button--primary"
                disabled={locked}
                aria-busy={busy === 'confirming'}
                onClick={() => void runImport()}
              >
                {busy === 'confirming' ? t.confirming : formatMessage(t.confirm, { count: importable })}
              </button>
            </div>
          )}
        </section>
      ) : null}
    </>
  )
}

/** The report's rows with a filter by outcome; rejected rows come first with their reasons. */
function ReportRows({ report }: { report: ImportReport }) {
  const { messages: m } = useLocale()
  const t = m.conceptos.import
  const { money } = useCurrency()
  const [filter, setFilter] = useState<RowFilter>('ALL')
  const rows = importRowsShown(report.rows, filter)
  const options: { value: RowFilter; label: string; count: number }[] = [
    { value: 'ALL', label: t.allRows, count: report.rowCount },
    { value: 'REJECTED', label: t.outcome.REJECTED, count: report.counts.rejected },
    { value: 'CREATE', label: t.outcome.CREATE, count: report.counts.create },
    { value: 'UPDATE', label: t.outcome.UPDATE, count: report.counts.update },
    { value: 'SKIP', label: t.outcome.SKIP, count: report.counts.skip },
  ]

  return (
    <div className="concept-import__report">
      <FilterTabs
        label={t.rowsFilter}
        options={options.filter((option) => option.value === 'ALL' || option.count > 0)}
        value={filter}
        onChange={setFilter}
      />
      {report.rowsTruncated ? <p className="cell-muted">{t.truncated}</p> : null}
      {rows.length === 0 ? (
        <p className="cell-muted">{t.noRows}</p>
      ) : (
        <div className="table-scroll">
          <table className="data-table data-table--compact concept-import__table">
            <thead>
              <tr>
                <th scope="col" className="conceptos-num">
                  {t.column.row}
                </th>
                <th scope="col">{t.column.outcome}</th>
                <th scope="col">{t.column.code}</th>
                <th scope="col">{t.column.description}</th>
                <th scope="col">{t.column.unit}</th>
                <th scope="col">{t.column.group}</th>
                <th scope="col" className="conceptos-num">
                  {t.column.price}
                </th>
                <th scope="col">{t.column.reasons}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.row} data-outcome={row.outcome}>
                  <td className="conceptos-num data-mono">{row.row}</td>
                  <td>
                    <span className="badge" data-tone={outcomeTone[row.outcome]}>
                      {t.outcome[row.outcome]}
                    </span>
                  </td>
                  <td className="data-mono">{row.codigo ?? ''}</td>
                  <td className="conceptos-description">{row.descripcion ?? ''}</td>
                  <td className="data-mono">{row.unidad ?? ''}</td>
                  <td className="data-mono">{row.grupo ?? ''}</td>
                  <td className="conceptos-num data-mono">
                    {row.precioUnitario === null ? '' : money(row.precioUnitario)}
                  </td>
                  <td>
                    {row.reasons.length > 0 ? (
                      <ul className="concept-import__reasons">
                        {row.reasons.map((reason) => (
                          <li key={reason.code}>{reasonText(reason, m)}</li>
                        ))}
                      </ul>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

const outcomeTone: Record<ImportReport['rows'][number]['outcome'], string> = {
  CREATE: 'success',
  UPDATE: 'accent',
  SKIP: 'muted',
  REJECTED: 'danger',
}
