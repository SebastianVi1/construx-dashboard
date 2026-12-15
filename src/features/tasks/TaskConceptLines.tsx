import { useId, useRef, useState, type FormEvent } from 'react'
import type { Insumo } from '../insumos/insumosApi'
import { Field, MONEY_DIGITS, NumberControl } from '../../components/form'
import { useCurrency } from '../../currency'
import { formatMessage, useLocale } from '../../i18n'
import { AddLineForm } from '../conceptos/AddLineForm'
import { PRICE_RULES, QUANTITY_RULES } from '../conceptos/conceptosRules'
import type { NewTaskConceptLine, TaskConceptLine, TaskConceptLinePatch } from './taskConceptApi'
import {
  CONCEPT_TEXT_LIMITS,
  emptyLineDraft,
  handLineBody,
  lineDraftErrors,
  lineDraftOf,
  lineEditPatch,
  type LineDraft,
} from './taskConceptRules'

type Props = {
  organizationId: string
  siteId: string
  lines: TaskConceptLine[]
  heading: string
  /** Shown under the heading, such as "quantities are per M2 of the concept". */
  note?: string
  /** The heading reads as unused (Manual price or a typed budget): the lines are kept but do not price the task. */
  unused?: boolean
  /** Sum of the line amounts; null hides the total row (the server did not send it). */
  linesCost: number | null
  /** The quantity and amount columns; hidden when the server sent them as null (T12). */
  showQuantity: boolean
  showAmount: boolean
  /** The concept's Unit, for the add form's quantity hint; absent when the task shows no Unit (a lump). */
  conceptUnit?: string
  /** Shown instead of the table when there are no lines; null shows nothing. */
  emptyText: string | null
  editable: boolean
  /** Copied lines only change their quantity: the page keeps them until Save, and the server copies the rest. */
  copiedQuantityOnly?: boolean
  /** True while another write runs. */
  busy: boolean
  /** Each resolves null once saved, or with the message to show. A catalog line also passes the picked insumo. */
  onAdd: (line: NewTaskConceptLine, insumo: Insumo | null) => Promise<string | null>
  onEdit: (line: TaskConceptLine, patch: TaskConceptLinePatch) => Promise<string | null>
  onRemove: (line: TaskConceptLine) => void
}

type Adding = 'catalog' | 'hand' | null

/** A line's name in labels: its insumo code, or its description when typed by hand. */
function lineName(line: TaskConceptLine): string {
  return line.insumoCodigo ?? line.description
}

/**
 * Task insumo lines with their amounts; writers edit, remove and add them (catalog or by hand). Used by the live
 * concept section, which sends each change at once, and by the task page's draft, which keeps them until Save.
 */
export function TaskConceptLines({
  organizationId,
  siteId,
  lines,
  heading,
  note,
  unused = false,
  linesCost,
  showQuantity,
  showAmount,
  conceptUnit,
  emptyText,
  editable,
  copiedQuantityOnly = false,
  busy,
  onAdd,
  onEdit,
  onRemove,
}: Props) {
  const { messages: m } = useLocale()
  const t = m.tasks.concept
  const { money } = useCurrency()
  const headingId = useId()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [adding, setAdding] = useState<Adding>(null)
  const taken = new Set(lines.flatMap((line) => (line.insumoCodigo ? [line.insumoCodigo] : [])))

  return (
    <section className="task-concept__lines" aria-labelledby={headingId}>
      <h4 id={headingId} className="concept-analysis__title" data-unused={unused}>
        {heading}
      </h4>
      {note ? <p className="task-concept__note">{note}</p> : null}

      {lines.length === 0 ? (
        emptyText ? <p className="site-budget__empty">{emptyText}</p> : null
      ) : (
        <div className="table-scroll">
          <table className="data-table data-table--compact concept-lines task-concept__table">
            <thead>
              <tr>
                <th scope="col">{t.column.insumo}</th>
                <th scope="col">{t.column.description}</th>
                <th scope="col">{t.column.unit}</th>
                {showQuantity ? (
                  <th scope="col" className="conceptos-num">
                    {t.column.quantity}
                  </th>
                ) : null}
                <th scope="col" className="conceptos-num">
                  {t.column.unitCost}
                </th>
                {showAmount ? (
                  <th scope="col" className="conceptos-num">
                    {t.column.amount}
                  </th>
                ) : null}
                {editable ? (
                  <th scope="col" className="cell-actions">
                    <span className="visually-hidden">{t.column.actions}</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {lines.map((line) =>
                editable && editingId === line.id ? (
                  <LineEditRow
                    key={line.id}
                    line={line}
                    busy={busy}
                    quantityOnly={copiedQuantityOnly && line.insumoCodigo !== null}
                    onCancel={() => setEditingId(null)}
                    onSave={async (patch) => {
                      const failure = await onEdit(line, patch)
                      if (failure === null) setEditingId(null)
                      return failure
                    }}
                  />
                ) : (
                  <tr key={line.id}>
                    <td className="data-mono">
                      {line.insumoCodigo ?? <span className="badge">{t.handMade}</span>}
                    </td>
                    <td>{line.description}</td>
                    <td className="data-mono">{line.unit}</td>
                    {showQuantity ? (
                      <td className="conceptos-num data-mono">{line.quantity === null ? null : String(line.quantity)}</td>
                    ) : null}
                    <td className="conceptos-num data-mono">{money(line.unitCost)}</td>
                    {showAmount ? (
                      <td className="conceptos-num data-mono">{line.amount === null ? null : money(line.amount)}</td>
                    ) : null}
                    {editable ? (
                      <td className="cell-actions">
                        <span className="task-concept__row-actions">
                          <button
                            type="button"
                            className="task-link"
                            disabled={busy || editingId !== null}
                            aria-label={formatMessage(t.editLineLabel, { name: lineName(line) })}
                            onClick={() => setEditingId(line.id)}
                          >
                            {t.editLine}
                          </button>
                          <button
                            type="button"
                            className="task-link task-link--danger"
                            disabled={busy || editingId !== null}
                            aria-label={formatMessage(t.removeLineLabel, { name: lineName(line) })}
                            onClick={() => onRemove(line)}
                          >
                            {t.removeLine}
                          </button>
                        </span>
                      </td>
                    ) : null}
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}

      {linesCost === null ? null : (
        <p className="task-concept__lines-total">
          <span>{t.linesCost}</span>
          <span className="data-mono">{money(linesCost)}</span>
        </p>
      )}

      {editable ? (
        <div className="task-concept__add">
          <div className="button-row">
            <button
              type="button"
              className="button button--small"
              aria-pressed={adding === 'catalog'}
              disabled={busy}
              onClick={() => setAdding(adding === 'catalog' ? null : 'catalog')}
            >
              {t.addInsumo}
            </button>
            <button
              type="button"
              className="button button--small"
              aria-pressed={adding === 'hand'}
              disabled={busy}
              onClick={() => setAdding(adding === 'hand' ? null : 'hand')}
            >
              {t.addByHand}
            </button>
          </div>
          {adding === 'catalog' ? (
            <AddLineForm
              organizationId={organizationId}
              siteId={siteId}
              conceptUnit={conceptUnit}
              taken={taken}
              onAdd={(insumoCodigo, quantity, insumo) => onAdd({ insumoCodigo, quantity }, insumo)}
            />
          ) : adding === 'hand' ? (
            <HandLineForm busy={busy} onAdd={(line) => onAdd(line, null)} onDone={() => setAdding(null)} />
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

type HandLineFormProps = {
  busy: boolean
  onAdd: (line: NewTaskConceptLine) => Promise<string | null>
  onDone: () => void
}

/** A line typed for this task only: description, unit, quantity and unit cost. */
export function HandLineForm({ busy, onAdd, onDone }: HandLineFormProps) {
  const { messages: m } = useLocale()
  const t = m.tasks.concept
  const currency = useCurrency()
  const [draft, setDraft] = useState<LineDraft>(emptyLineDraft)
  const [submitted, setSubmitted] = useState(false)
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const running = useRef(false)
  const errors = lineDraftErrors(draft, t.validation, currency)
  const shown = (field: keyof LineDraft) => (submitted ? errors[field] : undefined)
  const set = (patch: Partial<LineDraft>) => {
    setDraft((current) => ({ ...current, ...patch }))
    setProblem(null)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (running.current || busy) return
    setSubmitted(true)
    const first = (['description', 'unit', 'quantity', 'unitCost'] as const).find((field) => errors[field])
    if (first) {
      document.getElementById(`field-hand${first[0].toUpperCase()}${first.slice(1)}`)?.focus()
      return
    }
    running.current = true
    setSending(true)
    const failure = await onAdd(handLineBody(draft, currency))
    running.current = false
    setSending(false)
    setProblem(failure)
    if (failure === null) onDone()
  }

  return (
    <form className="concept-add task-concept__hand" onSubmit={(event) => void submit(event)} noValidate>
      <h4 className="concept-add__title">{t.addByHand}</h4>
      <Field
        config={{ name: 'handDescription', label: t.descriptionField, maxLength: CONCEPT_TEXT_LIMITS.description, autoComplete: 'off' }}
        value={draft.description}
        error={shown('description')}
        disabled={sending}
        onChange={(description) => set({ description })}
      />
      <div className="task-concept__pair task-concept__pair--three">
        <Field
          config={{ name: 'handUnit', label: t.unitField, placeholder: 'DIA', maxLength: CONCEPT_TEXT_LIMITS.unit, autoComplete: 'off' }}
          value={draft.unit}
          error={shown('unit')}
          disabled={sending}
          onChange={(unit) => set({ unit })}
        />
        <Field
          config={{ name: 'handQuantity', label: t.quantityField, type: 'number', ...QUANTITY_RULES }}
          value={draft.quantity}
          error={shown('quantity')}
          disabled={sending}
          onChange={(quantity) => set({ quantity })}
        />
        <Field
          config={{ name: 'handUnitCost', label: t.unitCostField, type: 'money', maxDigits: MONEY_DIGITS.amount }}
          value={draft.unitCost}
          error={shown('unitCost')}
          disabled={sending}
          onChange={(unitCost) => set({ unitCost })}
        />
      </div>
      {problem ? (
        <p className="form-error" role="alert">
          {problem}
        </p>
      ) : null}
      <div className="button-row button-row--end">
        <button type="button" className="button button--small" onClick={onDone} disabled={sending}>
          {t.cancel}
        </button>
        <button type="submit" className="button button--primary button--small" disabled={sending || busy} aria-busy={sending}>
          {sending ? t.adding : t.addLine}
        </button>
      </div>
    </form>
  )
}

type LineEditRowProps = {
  line: TaskConceptLine
  busy: boolean
  /** Only the quantity is editable; the description, Unit and cost show as text. */
  quantityOnly: boolean
  onCancel: () => void
  onSave: (patch: TaskConceptLinePatch) => Promise<string | null>
}

/** One line in edit mode, in place: every line is editable, copies included; the insumo code never changes. */
function LineEditRow({ line, busy, quantityOnly, onCancel, onSave }: LineEditRowProps) {
  const { messages: m } = useLocale()
  const t = m.tasks.concept
  const currency = useCurrency()
  const { money } = currency
  const errorId = useId()
  const [draft, setDraft] = useState<LineDraft>(() => lineDraftOf(line, currency))
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const running = useRef(false)
  const errors = lineDraftErrors(draft, t.validation, currency)
  const firstError = Object.values(errors)[0]
  const set = (patch: Partial<LineDraft>) => {
    setDraft((current) => ({ ...current, ...patch }))
    setProblem(null)
  }
  const name = lineName(line)
  const describedBy = problem || firstError ? errorId : undefined

  async function save() {
    if (running.current || busy) return
    if (firstError) return setProblem(firstError)
    const patch = lineEditPatch(line, draft, currency)
    if (Object.keys(patch).length === 0) return onCancel()
    running.current = true
    setSending(true)
    const failure = await onSave(patch)
    running.current = false
    setSending(false)
    setProblem(failure)
  }

  return (
    <tr className="task-concept__editing">
      <td className="data-mono">{line.insumoCodigo ?? <span className="badge">{t.handMade}</span>}</td>
      <td>
        {quantityOnly ? line.description : <input
          className="form-field__control"
          aria-label={`${t.column.description}, ${name}`}
          aria-describedby={describedBy}
          maxLength={CONCEPT_TEXT_LIMITS.description}
          value={draft.description}
          readOnly={sending}
          onChange={(event) => set({ description: event.target.value })}
        />}
        {problem ?? firstError ? (
          <p id={errorId} className="form-field__error" role="alert">
            {problem ?? firstError}
          </p>
        ) : null}
      </td>
      <td className={quantityOnly ? 'data-mono' : undefined}>
        {quantityOnly ? line.unit : <input
          className="form-field__control task-concept__unit-input"
          aria-label={`${t.column.unit}, ${name}`}
          aria-describedby={describedBy}
          maxLength={CONCEPT_TEXT_LIMITS.unit}
          value={draft.unit}
          readOnly={sending}
          onChange={(event) => set({ unit: event.target.value })}
        />}
      </td>
      <td className="conceptos-num">
        <NumberControl
          {...QUANTITY_RULES}
          className="form-field__control concept-quantity"
          aria-label={`${t.column.quantity}, ${name}`}
          aria-describedby={describedBy}
          readOnly={sending}
          value={draft.quantity}
          onChange={(quantity) => set({ quantity })}
        />
      </td>
      <td className="conceptos-num">
        {quantityOnly ? <span className="data-mono">{money(line.unitCost)}</span> : <NumberControl
          {...PRICE_RULES}
          money
          className="form-field__control concept-quantity"
          aria-label={`${t.column.unitCost}, ${name}`}
          aria-describedby={describedBy}
          readOnly={sending}
          value={draft.unitCost}
          onChange={(unitCost) => set({ unitCost })}
        />}
      </td>
      <td className="conceptos-num data-mono">{line.amount === null ? null : money(line.amount)}</td>
      <td className="cell-actions">
        <span className="task-concept__row-actions">
          <button type="button" className="button button--small" disabled={sending || busy} aria-busy={sending} onClick={() => void save()}>
            {sending ? t.saving : t.saveChange}
          </button>
          <button type="button" className="button button--small" disabled={sending} onClick={onCancel}>
            {t.cancel}
          </button>
        </span>
      </td>
    </tr>
  )
}
