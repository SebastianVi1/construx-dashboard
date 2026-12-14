import { useId, useState, type FormEvent } from 'react'
import { NumberControl } from '../../components/form'
import { currencySymbol, useCurrency } from '../../currency'
import { formatMessage, useLocale } from '../../i18n'
import type { ConceptDetail, ConceptPriceChange, PriceMode } from './conceptosApi'
import { manualPriceValue, PRICE_RULES, priceLabel, priceRequest, type PriceAction } from './conceptosRules'

type Props = {
  detail: ConceptDetail
  /** MANAGE_PRICES: the mode switch and the manual price field. */
  canEdit: boolean
  /** Send a price change; resolves null when saved, or with the message to show. */
  onChange: (change: Omit<ConceptPriceChange, 'conceptoCodigo'>) => Promise<string | null>
}

const modes: PriceMode[] = ['ANALYSIS', 'MANUAL']

/** The concept's effective unit price, its source, and (with MANAGE_PRICES) where that price comes from. */
export function PriceBlock({ detail, canEdit, onChange }: Props) {
  const { messages: m } = useLocale()
  const t = m.conceptos.price
  const { money } = useCurrency()
  const groupName = useId()
  // Manual chosen with no stored price: only the field opens, nothing is sent until a value is saved.
  const [revealed, setRevealed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const label = priceLabel(detail, m, money)
  const shownMode: PriceMode = revealed && detail.priceMode === 'ANALYSIS' ? 'MANUAL' : detail.priceMode

  async function act(action: PriceAction): Promise<boolean> {
    if (busy) return false
    setProblem(null)
    const request = priceRequest(detail, action)
    if (request === 'reveal') {
      setRevealed(true)
      return false
    }
    if (request === null) {
      setRevealed(false)
      return false
    }
    setBusy(true)
    const failure = await onChange(request)
    setBusy(false)
    setProblem(failure)
    if (failure === null) setRevealed(false)
    return failure === null
  }

  return (
    <section className="concept-price" aria-labelledby={`${groupName}-title`} data-source={detail.priceSource}>
      <div className="concept-price__figure">
        <h4 id={`${groupName}-title`} className="concept-price__title">
          {t.title}
        </h4>
        <p className="concept-price__value">
          <span className="concept-price__amount data-mono" data-none={label.source === null}>
            {label.amount}
          </span>
          {label.source === null ? null : (
            <span className="concept-price__unit">{formatMessage(t.perUnit, { unidad: detail.unidad })}</span>
          )}
          {label.source === null ? null : (
            <span className="badge" data-tone={detail.priceSource === 'ANALYSIS' ? 'accent' : undefined}>
              {label.source}
            </span>
          )}
        </p>
        {label.source === null ? <p className="cell-muted concept-price__hint">{t.noneHint}</p> : null}
      </div>

      {canEdit ? (
        <div className="concept-price__controls">
          <fieldset className="concept-price__switch" disabled={busy}>
            <legend className="visually-hidden">{t.mode}</legend>
            {modes.map((mode) => (
              <label key={mode} data-checked={shownMode === mode}>
                <input
                  type="radio"
                  name={groupName}
                  value={mode}
                  checked={shownMode === mode}
                  onChange={() => void act({ type: mode === 'MANUAL' ? 'chooseManual' : 'chooseAnalysis' })}
                />
                <span>{t.modes[mode]}</span>
              </label>
            ))}
          </fieldset>
          {shownMode === 'MANUAL' ? (
            <ManualPriceForm
              key={`${detail.manualPrice}`}
              manualPrice={detail.manualPrice}
              unidad={detail.unidad}
              busy={busy}
              onCancel={revealed ? () => setRevealed(false) : undefined}
              onInvalid={() => setProblem(t.invalid)}
              onSave={(manualPrice) => act({ type: 'save', manualPrice })}
            />
          ) : null}
        </div>
      ) : (
        <p className="cell-muted concept-price__mode-text">
          {formatMessage(t.modeText, { mode: t.modes[detail.priceMode] })}
        </p>
      )}

      {problem ? (
        <p className="form-error concept-price__error" role="alert">
          {problem}
        </p>
      ) : null}
    </section>
  )
}

type ManualPriceFormProps = {
  /** The stored price in MXN, or null when none was ever saved. */
  manualPrice: number | null
  unidad: string
  busy: boolean
  /** Only while the field was opened without a stored price: closes it and returns to the analysis. */
  onCancel?: () => void
  onInvalid: () => void
  onSave: (manualPriceMxn: number) => Promise<boolean>
}

/** The Manual price, typed in the display currency and stored in MXN. */
function ManualPriceForm({ manualPrice, unidad, busy, onCancel, onInvalid, onSave }: ManualPriceFormProps) {
  const { messages: m } = useLocale()
  const t = m.conceptos.price
  const { currency, fromMxn, toMxn } = useCurrency()
  const fieldId = useId()
  const hintId = useId()
  const initial = manualPrice === null ? '' : fromMxn(manualPrice).toFixed(2)
  const [text, setText] = useState(initial)
  const unchanged = manualPrice !== null && text === initial

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = manualPriceValue(text)
    if (value === null) return onInvalid()
    // An untouched field keeps the stored pesos exactly, instead of a currency round trip.
    await onSave(unchanged && manualPrice !== null ? manualPrice : toMxn(value))
  }

  return (
    <form className="concept-price__form" onSubmit={(event) => void submit(event)} noValidate>
      <label htmlFor={fieldId} className="concept-add__label">
        {t.manualField}
      </label>
      <div className="concept-price__row">
        <span className="concept-price__field">
          <span className="concept-price__symbol" aria-hidden="true">
            {currencySymbol[currency]}
          </span>
          <NumberControl
            {...PRICE_RULES}
            money
            id={fieldId}
            className="form-field__control"
            aria-describedby={hintId}
            readOnly={busy}
            value={text}
            onChange={setText}
          />
        </span>
        <button type="submit" className="button button--small" disabled={busy || unchanged} aria-busy={busy}>
          {busy ? t.saving : t.save}
        </button>
        {onCancel ? (
          <button type="button" className="button button--small" onClick={onCancel} disabled={busy}>
            {t.cancel}
          </button>
        ) : null}
      </div>
      <span id={hintId} className="cell-muted concept-add__hint">
        {formatMessage(t.manualHint, { unidad })}
      </span>
    </form>
  )
}
