import { useEffect, useRef, useState } from 'react'
import { useRemoteData } from '../../components/data/useRemoteData'
import { NumberControl } from '../../components/form'
import { ConfirmDialog } from '../../components/modal'
import { Notice, SkeletonRows } from '../../components/page'
import { useCurrency } from '../../currency'
import { formatMessage, useLocale } from '../../i18n'
import { AddLineForm } from './AddLineForm'
import { PriceBlock } from './PriceBlock'
import {
  addConceptLine,
  changeLineQuantity,
  getConceptDetail,
  removeConceptLine,
  setConceptPrice,
  type AnalysisLine,
  type ConceptDetail,
} from './conceptosApi'
import { conceptoErrorKind, conceptoErrorText, grupoLabel, QUANTITY_RULES, quantityValue } from './conceptosRules'

type Props = {
  organizationId: string
  siteId: string
  codigo: string
  canEdit: boolean
  /** Called with the detail each successful write answered. */
  onChanged: (detail: ConceptDetail) => void
  onClose: () => void
}

/** One concept with the company's analysis lines and the computed direct cost; editable with MANAGE_PRICES. */
export function ConceptAnalysis({ organizationId, siteId, codigo, canEdit, onChanged, onClose }: Props) {
  const { messages: m } = useLocale()
  const t = m.conceptos
  const a = t.analysis
  const { money } = useCurrency()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const detail = useRemoteData(`${organizationId}:concepto:${codigo}`, () => getConceptDetail(organizationId, codigo), {
    gone: (error) => conceptoErrorKind(error) === 'notFound',
  })
  const [error, setError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<AnalysisLine | null>(null)
  const [removeError, setRemoveError] = useState<string | null>(null)

  // Opening a concept moves focus to its analysis, so keyboard and narrow-screen users land on it.
  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  /** Run a write; its answer replaces the detail. Resolves with the bilingual failure message, or null. */
  async function write(action: () => Promise<ConceptDetail>): Promise<string | null> {
    try {
      const next = await action()
      detail.update(() => next)
      onChanged(next)
      return null
    } catch (failure) {
      if (conceptoErrorKind(failure) === 'notFound') detail.reload()
      return conceptoErrorText(failure, m)
    }
  }

  const data = detail.data
  const takenInsumos = new Set(data?.lines.map((line) => line.insumo.codigo))

  return (
    <article className="concept-sheet" aria-labelledby="concept-sheet-heading">
      <header className="concept-sheet__header">
        <div className="concept-sheet__title">
          <h3 id="concept-sheet-heading" ref={headingRef} tabIndex={-1} className="data-mono">
            {codigo}
          </h3>
          {data ? (
            <>
              <p className="concept-sheet__description">{data.descripcion}</p>
              <p className="concept-sheet__meta">
                <span className="badge" data-tone="accent">
                  {formatMessage(a.unit, { unidad: data.unidad })}
                </span>
                {data.grupo ? <span className="badge">{grupoLabel(data.grupo, m)}</span> : null}
              </p>
            </>
          ) : null}
        </div>
        <button type="button" className="button button--small" onClick={onClose}>
          {a.close}
        </button>
      </header>

      {detail.status === 'error' && !data ? (
        <Notice tone="error" action={{ label: t.retry, onClick: detail.reload }}>
          {conceptoErrorKind(detail.error) === 'notFound'
            ? a.notFound
            : conceptoErrorKind(detail.error) === 'unavailable'
              ? m.insumos.unavailable
              : a.loadError}
        </Notice>
      ) : !data ? (
        <SkeletonRows rows={4} />
      ) : (
        <>
          <PriceBlock
            detail={data}
            canEdit={canEdit}
            onChange={(change) => write(() => setConceptPrice(organizationId, { conceptoCodigo: data.codigo, ...change }))}
          />

          <h4 className="concept-analysis__title" data-unused={data.priceMode === 'MANUAL'}>
            {data.priceMode === 'MANUAL' ? a.titleUnused : a.title}
          </h4>
          {error ? (
            <p className="form-error" role="alert">
              {error}
            </p>
          ) : null}

          {data.lines.length === 0 ? (
            <p className="site-budget__empty">
              {a.noLines} {canEdit ? a.noLinesEditor : null}
            </p>
          ) : (
            <div className="table-scroll">
              <table className="data-table data-table--compact concept-lines">
                <thead>
                  <tr>
                    <th scope="col">{a.column.code}</th>
                    <th scope="col">{a.column.description}</th>
                    <th scope="col">{a.column.unit}</th>
                    <th scope="col" className="conceptos-num">
                      {a.column.cost}
                    </th>
                    <th scope="col" className="conceptos-num">
                      {a.column.quantity}
                    </th>
                    <th scope="col" className="conceptos-num">
                      {a.column.amount}
                    </th>
                    {canEdit ? (
                      <th scope="col" className="cell-actions">
                        <span className="visually-hidden">{a.column.actions}</span>
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {data.lines.map((line) => (
                    <tr key={line.id} data-missing={line.missing}>
                      <td className="data-mono">{line.insumo.codigo}</td>
                      <td>
                        {line.missing ? (
                          <span className="badge" data-tone="warning">
                            {a.missing}
                          </span>
                        ) : (
                          line.insumo.descripcion
                        )}
                      </td>
                      <td className="data-mono">{line.insumo.unidad ?? ''}</td>
                      <td className="conceptos-num data-mono">
                        {line.insumo.costo === null ? '' : money(line.insumo.costo)}
                      </td>
                      <td className="conceptos-num data-mono">
                        {canEdit ? (
                          <QuantityCell
                            key={`${line.id}:${line.quantity}`}
                            line={line}
                            label={formatMessage(m.conceptos.edit.quantityLabel, { codigo: line.insumo.codigo })}
                            savingLabel={m.conceptos.edit.saving}
                            onSave={async (quantity) => {
                              setError(null)
                              const failure = await write(() => changeLineQuantity(organizationId, line.id, quantity))
                              setError(failure)
                              return failure === null
                            }}
                          />
                        ) : (
                          String(line.quantity)
                        )}
                      </td>
                      <td className="conceptos-num data-mono">{money(line.amount)}</td>
                      {canEdit ? (
                        <td className="cell-actions">
                          <button
                            type="button"
                            className="button button--small"
                            aria-label={formatMessage(t.remove.label, { codigo: line.insumo.codigo })}
                            onClick={() => {
                              setRemoveError(null)
                              setRemoving(line)
                            }}
                          >
                            {t.remove.button}
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="concept-total" role="status">
            <div>
              <p className="concept-total__label">{a.directCost}</p>
              <p className="concept-total__note">{a.directCostNote}</p>
            </div>
            <p className="concept-total__amount data-mono">{money(data.directCost)}</p>
          </div>
          {data.missingCount > 0 ? (
            <p className="concept-sheet__warning">{formatMessage(a.missingSummary, { count: data.missingCount })}</p>
          ) : null}

          {canEdit ? (
            <AddLineForm
              organizationId={organizationId}
              siteId={siteId}
              conceptUnit={data.unidad}
              taken={takenInsumos}
              onAdd={(insumoCodigo, quantity) =>
                write(() => addConceptLine(organizationId, { conceptoCodigo: data.codigo, insumoCodigo, quantity }))
              }
            />
          ) : (
            <p className="cell-muted concept-sheet__readonly">{a.readOnly}</p>
          )}
        </>
      )}

      {removing ? (
        <ConfirmDialog
          title={t.remove.title}
          body={formatMessage(t.remove.body, { insumo: removing.insumo.codigo, concepto: codigo })}
          confirmLabel={t.remove.confirm}
          pendingLabel={t.remove.pending}
          cancelLabel={t.remove.cancel}
          error={removeError}
          onConfirm={async () => {
            setRemoveError(null)
            const failure = await write(() => removeConceptLine(organizationId, removing.id))
            if (failure === null) setRemoving(null)
            else setRemoveError(failure)
          }}
          onClose={() => setRemoving(null)}
        />
      ) : null}
    </article>
  )
}

type QuantityCellProps = {
  line: AnalysisLine
  label: string
  savingLabel: string
  onSave: (quantity: number) => Promise<boolean>
}

/** The quantity of a line, saved when the field is left or Enter is pressed; Escape puts the saved value back. */
function QuantityCell({ line, label, savingLabel, onSave }: QuantityCellProps) {
  const [text, setText] = useState(String(line.quantity))
  const [busy, setBusy] = useState(false)
  const value = quantityValue(text)

  async function commit() {
    if (busy) return
    if (value === null) {
      setText(String(line.quantity))
      return
    }
    if (value === line.quantity) return
    setBusy(true)
    const saved = await onSave(value)
    // A successful save remounts this cell with the new quantity; a failed one keeps the typed text to fix.
    if (!saved) setBusy(false)
  }

  return (
    <NumberControl
      {...QUANTITY_RULES}
      className="form-field__control concept-quantity"
      aria-label={label}
      aria-invalid={value === null}
      aria-busy={busy}
      title={busy ? savingLabel : undefined}
      readOnly={busy}
      value={text}
      onChange={setText}
      onBlur={() => void commit()}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault()
          void commit()
        } else if (event.key === 'Escape') {
          setText(String(line.quantity))
        }
      }}
    />
  )
}
