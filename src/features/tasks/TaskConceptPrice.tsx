import { useId, useState, type FormEvent } from 'react'
import { NumberControl } from '../../components/form'
import { currencySymbol, useCurrency } from '../../currency'
import { formatMessage, useLocale } from '../../i18n'
import { PRICE_RULES } from '../conceptos/conceptosRules'
import type { TaskConceptPatch, TaskConceptView, TaskPriceMode } from './taskConceptApi'
import { priceIssue, taskPriceRequest } from './taskConceptRules'

type Props = {
  view: TaskConceptView
  /**
   * `lump`: a Task concept priced by insumos alone (quantity 1, T11). Its unit price is the task budget, so it reads
   * "Task budget", "Typed by hand" / "From insumos", with no Unit anywhere.
   */
  variant?: 'concept' | 'lump'
  editable: boolean
  /** True while another write of the section runs. */
  busy: boolean
  /** Send a price change; resolves null when saved, or with the message to show. */
  onChange: (patch: TaskConceptPatch) => Promise<string | null>
}

const conceptModes: TaskPriceMode[] = ['ANALYSIS', 'MANUAL']
const lumpModes: TaskPriceMode[] = ['MANUAL', 'ANALYSIS']

/**
 * The effective unit price with its source and, for writers, the "From insumos / Manual price" switch; for a lump,
 * the task budget with "Typed by hand / From insumos". Nothing is drawn for a figure the server sent as null.
 */
export function TaskConceptPrice({ view, variant = 'concept', editable, busy, onChange }: Props) {
  const { messages: m } = useLocale()
  const t = m.tasks.concept
  const lump = variant === 'lump'
  const modes = lump ? lumpModes : conceptModes
  const modeLabel = lump ? m.tasks.form.budgetSource : t.modeLabel
  const modeName = (mode: TaskPriceMode) =>
    lump ? (mode === 'MANUAL' ? m.tasks.form.budgetTyped : m.tasks.form.budgetInsumos) : t.modes[mode]
  const figure = lump ? view.plannedCost : view.unitPrice
  const { money } = useCurrency()
  const groupName = useId()
  // Manual chosen with no stored price: only the field opens; nothing is sent until a value is saved.
  const [revealed, setRevealed] = useState(false)
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const shownMode: TaskPriceMode = revealed && view.priceMode === 'ANALYSIS' ? 'MANUAL' : view.priceMode
  const locked = busy || sending

  async function act(action: Parameters<typeof taskPriceRequest>[1]): Promise<boolean> {
    if (locked) return false
    setProblem(null)
    const request = taskPriceRequest(view, action)
    if (request === 'reveal') {
      setRevealed(true)
      return false
    }
    if (request === null) {
      setRevealed(false)
      return false
    }
    setSending(true)
    const failure = await onChange(request)
    setSending(false)
    setProblem(failure)
    if (failure === null) setRevealed(false)
    return failure === null
  }

  return (
    <section className="task-concept__price concept-price" aria-labelledby={`${groupName}-title`}>
      <div className="concept-price__figure">
        <h4 id={`${groupName}-title`} className="concept-price__title">
          {lump ? (editable ? m.tasks.money.allocated : t.plannedCost) : t.unitPrice}
        </h4>
        {figure === null ? null : (
          <p className="concept-price__value">
            <span className="concept-price__amount data-mono">{money(figure)}</span>
            {lump ? null : <span className="concept-price__unit">{formatMessage(t.perUnit, { unit: view.unit })}</span>}
            <span className="badge" data-tone={view.priceMode === 'ANALYSIS' ? 'accent' : undefined}>
              {t.source[view.priceMode]}
            </span>
          </p>
        )}
      </div>

      {editable ? (
        <div className="concept-price__controls">
          <fieldset className="concept-price__switch" disabled={locked}>
            <legend className="visually-hidden">{modeLabel}</legend>
            {modes.map((mode) => (
              <label key={mode} data-checked={shownMode === mode}>
                <input
                  type="radio"
                  name={groupName}
                  value={mode}
                  checked={shownMode === mode}
                  onChange={() => void act({ type: mode === 'MANUAL' ? 'chooseManual' : 'chooseAnalysis' })}
                />
                <span>{modeName(mode)}</span>
              </label>
            ))}
          </fieldset>
          {shownMode === 'MANUAL' ? (
            <ManualPriceForm
              key={`${view.manualUnitPrice}`}
              manualUnitPrice={view.manualUnitPrice}
              label={lump ? m.tasks.money.allocated : t.manualField}
              hint={lump ? t.typedHint : formatMessage(t.manualHint, { unit: view.unit })}
              busy={locked}
              onCancel={revealed ? () => setRevealed(false) : undefined}
              onInvalid={setProblem}
              onSave={(manualPrice) => act({ type: 'save', manualPrice })}
            />
          ) : null}
        </div>
      ) : lump ? null : (
        <p className="cell-muted concept-price__mode-text">
          {t.modeLabel}: {t.modes[view.priceMode]}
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
  /** The stored price in MXN, or null when none was ever stored. */
  manualUnitPrice: number | null
  label: string
  hint: string
  busy: boolean
  /** Only while the field was opened without a stored price: closes it and returns to the insumos. */
  onCancel?: () => void
  onInvalid: (message: string) => void
  onSave: (manualPriceMxn: number) => Promise<boolean>
}

/** The Manual unit price, typed in the display currency and stored in MXN. */
function ManualPriceForm({ manualUnitPrice, label, hint, busy, onCancel, onInvalid, onSave }: ManualPriceFormProps) {
  const { messages: m } = useLocale()
  const t = m.tasks.concept
  const currency = useCurrency()
  const fieldId = useId()
  const hintId = useId()
  const initial = manualUnitPrice === null ? '' : currency.fromMxn(manualUnitPrice).toFixed(2)
  const [text, setText] = useState(initial)
  const unchanged = manualUnitPrice !== null && text === initial

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const issue = priceIssue(text, t.validation, currency)
    if (issue) return onInvalid(issue)
    // An untouched field keeps the stored pesos exactly, instead of a currency round trip.
    await onSave(unchanged && manualUnitPrice !== null ? manualUnitPrice : currency.toMxn(Number(text)))
  }

  return (
    <form className="concept-price__form" onSubmit={(event) => void submit(event)} noValidate>
      <label htmlFor={fieldId} className="concept-add__label">
        {label}
      </label>
      <div className="concept-price__row">
        <span className="concept-price__field">
          <span className="concept-price__symbol" aria-hidden="true">
            {currencySymbol[currency.currency]}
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
          {busy ? t.saving : t.saveChange}
        </button>
        {onCancel ? (
          <button type="button" className="button button--small" onClick={onCancel} disabled={busy}>
            {t.cancel}
          </button>
        ) : null}
      </div>
      <span id={hintId} className="cell-muted concept-add__hint">
        {hint}
      </span>
    </form>
  )
}
