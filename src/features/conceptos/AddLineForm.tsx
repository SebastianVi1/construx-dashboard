import { useEffect, useId, useState, type FormEvent } from 'react'
import { useRemoteData } from '../../components/data/useRemoteData'
import { NumberControl } from '../../components/form'
import { useCurrency } from '../../currency'
import { formatMessage, useLocale } from '../../i18n'
import { searchInsumos, type Insumo } from '../insumos/insumosApi'
import { QUANTITY_RULES, quantityValue } from './conceptosRules'

const PICKER_SIZE = 8
const TYPING_DELAY_MS = 300

type Props = {
  organizationId: string
  siteId: string
  /** Unit of the concept, for the quantity hint ("per M2 of the concept"); absent when there is no concept Unit. */
  conceptUnit?: string
  /** Insumo codes already in the analysis; they show but cannot be picked again. */
  taken: ReadonlySet<string>
  /**
   * Resolves null once the line was added (the form then clears), or with the message to show. The picked insumo is
   * passed too, for callers that keep the line locally until a later save.
   */
  onAdd: (insumoCodigo: string, quantity: number, insumo: Insumo) => Promise<string | null>
}

/** Pick an insumo through the existing insumos search and add it to the analysis with a quantity. */
export function AddLineForm({ organizationId, siteId, conceptUnit, taken, onAdd }: Props) {
  const { messages: m } = useLocale()
  const t = m.conceptos.add
  const { money } = useCurrency()
  const searchId = useId()
  const quantityId = useId()
  const hintId = useId()
  const resultsId = useId()
  const [typed, setTyped] = useState('')
  const [q, setQ] = useState('')
  const [insumo, setInsumo] = useState<Insumo | null>(null)
  const [quantity, setQuantity] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), TYPING_DELAY_MS)
    return () => clearTimeout(timer)
  }, [typed])

  const results = useRemoteData(
    insumo === null && q ? `${organizationId}:${siteId}:concept-insumo-picker:${q}` : null,
    () => searchInsumos(organizationId, siteId, { q, tipo: '', page: 0, size: PICKER_SIZE }),
    { remember: false },
  )

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const value = quantityValue(quantity)
    if (insumo === null) return setProblem(t.pickInsumo)
    if (value === null) return setProblem(t.invalidQuantity)
    setProblem(null)
    setBusy(true)
    const failure = await onAdd(insumo.codigo, value, insumo)
    setBusy(false)
    setProblem(failure)
    if (failure === null) {
      setInsumo(null)
      setTyped('')
      setQ('')
      setQuantity('')
    }
  }

  return (
    <form className="concept-add" onSubmit={(event) => void submit(event)} noValidate>
      <h4 className="concept-add__title">{t.title}</h4>
      <div className="concept-add__fields">
        <div className="concept-add__insumo">
          {insumo ? (
            <>
              <span className="concept-add__label">{t.insumo}</span>
              <div className="concept-add__chosen">
                <span className="data-mono">{insumo.codigo}</span>
                <span className="concept-add__chosen-text">{insumo.descripcion}</span>
                <span className="data-mono cell-muted">
                  {insumo.unidad} · {money(insumo.costo)}
                </span>
                <button type="button" className="button button--small" onClick={() => setInsumo(null)} disabled={busy}>
                  {t.change}
                </button>
              </div>
            </>
          ) : (
            <>
              <label htmlFor={searchId} className="concept-add__label">
                {t.insumo}
              </label>
              <input
                id={searchId}
                type="search"
                className="form-field__control"
                value={typed}
                placeholder={t.insumoPlaceholder}
                aria-controls={resultsId}
                onChange={(event) => setTyped(event.target.value)}
              />
              <div id={resultsId} className="concept-picker" aria-live="polite">
                {!q ? null : results.status === 'error' ? (
                  <p className="cell-muted">{t.insumoLoadError}</p>
                ) : !results.data ? null : results.data.items.length === 0 ? (
                  <p className="cell-muted">{t.noInsumos}</p>
                ) : (
                  <ul>
                    {results.data.items.map((option) => {
                      const already = taken.has(option.codigo)
                      return (
                        <li key={option.codigo}>
                          <button
                            type="button"
                            className="concept-picker__option"
                            disabled={already}
                            onClick={() => {
                              setInsumo(option)
                              setProblem(null)
                            }}
                          >
                            <span className="data-mono">{option.codigo}</span>
                            <span className="concept-picker__text">
                              {option.descripcion}
                              {already ? <em> ({t.alreadyAdded})</em> : null}
                            </span>
                            <span className="data-mono cell-muted">
                              {option.unidad} · {money(option.costo)}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>
        <div className="concept-add__quantity">
          <label htmlFor={quantityId} className="concept-add__label">
            {t.quantity}
          </label>
          <NumberControl
            {...QUANTITY_RULES}
            id={quantityId}
            className="form-field__control"
            aria-describedby={conceptUnit ? hintId : undefined}
            value={quantity}
            onChange={(next) => {
              setQuantity(next)
              setProblem(null)
            }}
          />
          {conceptUnit ? (
            <span id={hintId} className="cell-muted concept-add__hint">
              {formatMessage(t.quantityHint, { unidad: conceptUnit })}
            </span>
          ) : null}
        </div>
      </div>
      {problem ? (
        <p className="form-error" role="alert">
          {problem}
        </p>
      ) : null}
      <div className="button-row button-row--end">
        <button type="submit" className="button button--primary" disabled={busy} aria-busy={busy}>
          {busy ? t.adding : t.submit}
        </button>
      </div>
    </form>
  )
}
