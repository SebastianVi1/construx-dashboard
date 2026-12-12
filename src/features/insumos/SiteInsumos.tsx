import './insumos.css'
import { useEffect, useId, useState } from 'react'
import { useRemoteData } from '../../components/data/useRemoteData'
import { Notice, SkeletonTable } from '../../components/page'
import { useCurrency } from '../../currency'
import { formatMessage, useLocale } from '../../i18n'
import { ApiError } from '../../lib/http'
import { listInsumoTipos, pageCount, searchInsumos } from './insumosApi'

const PAGE_SIZE = 50
const TYPING_DELAY_MS = 300

type Props = { organizationId: string; siteId: string }

/** Search and browse the global insumos catalog from a site. */
export function SiteInsumos({ organizationId, siteId }: Props) {
  const { messages: m } = useLocale()
  const t = m.insumos
  const { money } = useCurrency()
  const searchId = useId()
  const tipoId = useId()
  const [typed, setTyped] = useState('')
  const [filter, setFilter] = useState({ q: '', tipo: '', page: 0 })

  // Commit what was typed after a pause, and go back to the first page for the new search.
  useEffect(() => {
    const timer = setTimeout(() => setFilter((f) => (f.q === typed ? f : { ...f, q: typed, page: 0 })), TYPING_DELAY_MS)
    return () => clearTimeout(timer)
  }, [typed])

  const tipos = useRemoteData(`${organizationId}:${siteId}:insumo-tipos`, () => listInsumoTipos(organizationId, siteId))
  const found = useRemoteData(`${organizationId}:${siteId}:insumos:${filter.q}:${filter.tipo}:${filter.page}`, () =>
    searchInsumos(organizationId, siteId, { ...filter, size: PAGE_SIZE }),
  )

  const data = found.data
  const pages = data ? pageCount(data.total, PAGE_SIZE) : 1
  const unavailable = found.error instanceof ApiError && found.error.status === 503

  return (
    <section className="page-section" aria-labelledby="site-insumos-heading">
      <div className="page-section__header">
        <h2 id="site-insumos-heading">{t.title}</h2>
      </div>
      <p className="cell-muted">{t.intro}</p>

      <div className="insumos-filters">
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
        <label htmlFor={tipoId}>
          <span>{t.type}</span>
          <select
            id={tipoId}
            className="form-field__control"
            value={filter.tipo}
            onChange={(event) => setFilter({ ...filter, tipo: event.target.value, page: 0 })}
          >
            <option value="">{t.allTypes}</option>
            {(tipos.data ?? []).map((tipo) => (
              <option key={tipo.tipo} value={tipo.tipo}>
                {t.types[tipo.tipo] ?? tipo.tipo} ({tipo.count})
              </option>
            ))}
          </select>
        </label>
      </div>

      {found.status === 'error' && !data ? (
        <Notice tone="error" action={{ label: t.retry, onClick: found.reload }}>
          {unavailable ? t.unavailable : t.loadError}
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
            <table className="data-table data-table--compact">
              <thead>
                <tr>
                  <th scope="col">{t.column.code}</th>
                  <th scope="col">{t.column.description}</th>
                  <th scope="col">{t.column.unit}</th>
                  <th scope="col">{t.column.type}</th>
                  <th scope="col" className="expense-table__amount">
                    {t.column.cost}
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((insumo) => (
                  <tr key={insumo.codigo}>
                    <td className="data-mono">{insumo.codigo}</td>
                    <td>{insumo.descripcion}</td>
                    <td>{insumo.unidad}</td>
                    <td>{t.types[insumo.tipo] ?? insumo.tipo}</td>
                    <td className="expense-table__amount data-mono">{money(insumo.costo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="button-row insumos-pager">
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
    </section>
  )
}
