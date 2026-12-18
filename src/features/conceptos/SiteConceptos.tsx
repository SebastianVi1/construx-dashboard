import './conceptos.css'
import { useEffect, useId, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { useRemoteData } from '../../components/data/useRemoteData'
import { FilterTabs } from '../../components/filter'
import { ConfirmDialog } from '../../components/modal'
import { Notice, SkeletonTable } from '../../components/page'
import { useCurrency } from '../../currency'
import { formatMessage, useLocale } from '../../i18n'
import { ApiError } from '../../lib/http'
import { pageCount } from '../insumos/insumosApi'
import { deleteCompanyConcept } from './companyConceptsApi'
import { ConceptAnalysis } from './ConceptAnalysis'
import { conceptImportPath } from './conceptImportRules'
import {
  listConceptoGrupos,
  searchConceptos,
  type ConceptDetail,
  type ConceptSearchSource,
  type PriceSource,
} from './conceptosApi'
import { conceptoErrorKind, grupoLabel, priceLabel } from './conceptosRules'
import { MineTag } from './MineTag'

const PAGE_SIZE = 50
const TYPING_DELAY_MS = 300

type Props = {
  organizationId: string
  /** The Site the tab is opened from; the insumo picker searches through it. */
  siteId: string
  /** MANAGE_PRICES: add, change and remove analysis lines, import Company concepts and delete them. */
  canEdit: boolean
}

/**
 * Search the reference catalog and the company's own concepts (marked "Mine", listed first) and open the company's
 * unit price analysis of one concept. With MANAGE_PRICES: import a spreadsheet and delete a Company concept.
 */
export function SiteConceptos({ organizationId, siteId, canEdit }: Props) {
  const { messages: m } = useLocale()
  const t = m.conceptos
  const ti = t.import
  const { money } = useCurrency()
  const location = useLocation()
  const searchId = useId()
  const grupoId = useId()
  const [typed, setTyped] = useState('')
  const [filter, setFilter] = useState<{ q: string; grupo: string; page: number; source: ConceptSearchSource }>({
    q: '',
    grupo: '',
    page: 0,
    source: 'ALL',
  })
  const [selected, setSelected] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Commit what was typed after a pause, and go back to the first page for the new search.
  useEffect(() => {
    const timer = setTimeout(() => setFilter((f) => (f.q === typed ? f : { ...f, q: typed, page: 0 })), TYPING_DELAY_MS)
    return () => clearTimeout(timer)
  }, [typed])

  const grupos = useRemoteData(`${organizationId}:concepto-grupos`, () => listConceptoGrupos(organizationId))
  const found = useRemoteData(`${organizationId}:conceptos:${filter.q}:${filter.grupo}:${filter.source}:${filter.page}`, () =>
    searchConceptos(organizationId, { ...filter, size: PAGE_SIZE }),
  )

  const data = found.data
  const pages = data ? pageCount(data.total, PAGE_SIZE) : 1
  const unavailable = conceptoErrorKind(found.error) === 'unavailable'

  // A write answers the concept's detail; keep the row's line count and price in step without another request.
  function linesChanged(detail: ConceptDetail) {
    found.update((page) => ({
      ...page,
      items: page.items.map((item) =>
        item.codigo === detail.codigo
          ? {
              ...item,
              lineCount: detail.lines.length,
              priceMode: detail.priceMode,
              price: detail.price,
              priceSource: detail.priceSource,
            }
          : item,
      ),
    }))
  }

  async function remove(codigo: string) {
    try {
      await deleteCompanyConcept(organizationId, codigo)
      setDeleting(null)
      setNotice(formatMessage(ti.deleted, { code: codigo }))
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 404)) {
        setDeleteError(ti.deleteError)
        return
      }
      setDeleting(null)
      setNotice(ti.deleteGone)
    }
    if (selected === codigo) setSelected(null)
    found.reload()
    grupos.reload()
  }

  const sources: { value: ConceptSearchSource; label: string }[] = [
    { value: 'ALL', label: ti.sourceAll },
    { value: 'CATALOG', label: ti.sourceCatalog },
    { value: 'COMPANY', label: ti.sourceCompany },
  ]

  return (
    <section className="page-section" aria-labelledby="site-conceptos-heading">
      <div className="page-section__header">
        <h2 id="site-conceptos-heading">{t.title}</h2>
        {canEdit ? (
          <Link className="button button--small" to={conceptImportPath(siteId, location.pathname + location.search)}>
            {ti.button}
          </Link>
        ) : null}
      </div>
      <p className="cell-muted conceptos-intro">{t.intro}</p>
      {notice ? <Notice tone="success">{notice}</Notice> : null}

      <div className="conceptos-layout" data-open={selected !== null}>
        <div className="conceptos-browse">
          <FilterTabs
            label={ti.sourceFilter}
            options={sources}
            value={filter.source}
            onChange={(source) => setFilter({ ...filter, source, page: 0 })}
          />
          <div className="conceptos-filters">
            <label htmlFor={searchId}>
              <span>{t.search}</span>
              <input
                id={searchId}
                type="search"
                className="form-field__control"
                value={typed}
                placeholder={t.searchPlaceholder}
                onChange={(event) => setTyped(event.target.value)}
              />
            </label>
            <label htmlFor={grupoId}>
              <span>{t.group}</span>
              <select
                id={grupoId}
                className="form-field__control"
                value={filter.grupo}
                onChange={(event) => setFilter({ ...filter, grupo: event.target.value, page: 0 })}
              >
                <option value="">{t.allGroups}</option>
                {(grupos.data ?? []).map((grupo) => (
                  <option key={grupo.grupo} value={grupo.grupo}>
                    {grupoLabel(grupo.grupo, m)} ({grupo.count.toLocaleString()})
                  </option>
                ))}
              </select>
            </label>
          </div>

          {found.status === 'error' && !data ? (
            <Notice tone="error" action={{ label: t.retry, onClick: found.reload }}>
              {unavailable ? m.insumos.unavailable : t.loadError}
            </Notice>
          ) : !data ? (
            <SkeletonTable columns={5} compact />
          ) : data.items.length === 0 ? (
            <p className="site-budget__empty">{t.empty}</p>
          ) : (
            <>
              <p className="cell-muted" role="status">
                {formatMessage(t.results, { total: data.total.toLocaleString() })}
              </p>
              <div className="table-scroll">
                <table className="data-table data-table--compact conceptos-table">
                  <thead>
                    <tr>
                      <th scope="col">{t.column.code}</th>
                      <th scope="col">{t.column.description}</th>
                      <th scope="col">{t.column.unit}</th>
                      <th scope="col" className="conceptos-num">
                        {t.column.lines}
                      </th>
                      <th scope="col" className="conceptos-num">
                        {t.column.price}
                      </th>
                      {canEdit ? (
                        <th scope="col">
                          <span className="visually-hidden">{t.analysis.column.actions}</span>
                        </th>
                      ) : null}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((concepto) => {
                      const current = concepto.codigo === selected
                      return (
                        <tr key={concepto.codigo} aria-current={current ? 'true' : undefined}>
                          <td>
                            <button
                              type="button"
                              className="conceptos-open data-mono"
                              aria-label={formatMessage(t.open, { codigo: concepto.codigo })}
                              aria-pressed={current}
                              onClick={() => setSelected(concepto.codigo)}
                            >
                              {concepto.codigo}
                            </button>
                            <MineTag source={concepto.source} />
                          </td>
                          <td className="conceptos-description">{concepto.descripcion}</td>
                          <td className="data-mono">{concepto.unidad}</td>
                          <td className="conceptos-num data-mono" data-empty={concepto.lineCount === 0}>
                            {concepto.lineCount}
                          </td>
                          <td className="conceptos-num">
                            <PriceCell price={priceLabel(concepto, m, money)} source={concepto.priceSource} />
                          </td>
                          {canEdit ? (
                            <td>
                              {concepto.source === 'COMPANY' ? (
                                <button
                                  type="button"
                                  className="conceptos-delete"
                                  aria-label={formatMessage(ti.deleteLabel, { code: concepto.codigo })}
                                  onClick={() => {
                                    setNotice(null)
                                    setDeleteError(null)
                                    setDeleting(concepto.codigo)
                                  }}
                                >
                                  {ti.deleteAction}
                                </button>
                              ) : null}
                            </td>
                          ) : null}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
              <div className="button-row conceptos-pager">
                <button
                  type="button"
                  className="button button--small"
                  disabled={filter.page === 0}
                  onClick={() => setFilter({ ...filter, page: filter.page - 1 })}
                >
                  {t.previous}
                </button>
                <span className="cell-muted">{formatMessage(t.page, { page: filter.page + 1, pages })}</span>
                <button
                  type="button"
                  className="button button--small"
                  disabled={filter.page + 1 >= pages}
                  onClick={() => setFilter({ ...filter, page: filter.page + 1 })}
                >
                  {t.next}
                </button>
              </div>
            </>
          )}
        </div>

        {selected === null ? (
          <p className="conceptos-placeholder cell-muted">{t.pickPrompt}</p>
        ) : (
          <ConceptAnalysis
            key={selected}
            organizationId={organizationId}
            siteId={siteId}
            codigo={selected}
            canEdit={canEdit}
            onChanged={linesChanged}
            onClose={() => setSelected(null)}
          />
        )}
      </div>

      {deleting !== null ? (
        <ConfirmDialog
          title={ti.deleteTitle}
          body={formatMessage(ti.deleteBody, { code: deleting })}
          confirmLabel={ti.deleteConfirm}
          pendingLabel={ti.deleting}
          cancelLabel={ti.deleteCancel}
          error={deleteError}
          onConfirm={() => remove(deleting)}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </section>
  )
}

/** A row's effective price with its source tag, or "No price" in muted text. */
function PriceCell({ price, source }: { price: { amount: string; source: string | null }; source: PriceSource }) {
  if (price.source === null) return <span className="cell-muted">{price.amount}</span>
  return (
    <span className="conceptos-price">
      <span className="data-mono">{price.amount}</span>
      <span className="conceptos-price__tag" data-source={source}>
        {price.source}
      </span>
    </span>
  )
}
