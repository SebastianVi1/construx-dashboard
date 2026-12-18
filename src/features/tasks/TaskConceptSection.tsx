import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { useRemoteData } from '../../components/data/useRemoteData'
import { Field, NumberControl } from '../../components/form'
import { Notice, SkeletonRows } from '../../components/page'
import { useCurrency } from '../../currency'
import { formatMessage, useLocale } from '../../i18n'
import { QUANTITY_RULES, quantityValue } from '../conceptos/conceptosRules'
import { ConceptPicker } from './ConceptPicker'
import { AwaitingPriceBadge } from './TaskBits'
import {
  addTaskConceptLine,
  getTaskConcept,
  linkTaskConcept,
  refreshTaskConcept,
  removeTaskConcept,
  removeTaskConceptLine,
  unlinkTaskConcept,
  updateTaskConcept,
  updateTaskConceptLine,
  type Execution,
  type TaskConceptLine,
  type TaskConceptView,
} from './taskConceptApi'
import { TaskConceptLines } from './TaskConceptLines'
import { TaskConceptPrice } from './TaskConceptPrice'
import {
  CONCEPT_TEXT_LIMITS,
  conceptDisplay,
  isLump,
  skippedText,
  taskConceptErrorKind,
  taskConceptErrorText,
  taskWithConcept,
  taskWithoutConcept,
  type ConceptDisplay,
  type TaskConceptActions,
} from './taskConceptRules'
import type { PhaseRef, Task } from './tasksApi'
import '../conceptos/conceptos.css'

type Props = {
  at: PhaseRef
  task: Task
  /** The caller's concept rights; `seePlanned` gates the quantity, the Planned cost and the comparison. */
  actions: TaskConceptActions
  /** Show the write controls; only on the task page, and only when `actions.edit`. */
  editable: boolean
  /** Part of the load key: a recorded expense changes `execution`, so the section reads it again. */
  reloadKey?: number
  /** The section heading; defaults to "Concept", or "Budget" for a lump. */
  title?: string
  /** Called with the task as a write leaves it (its budget is the Planned cost), or without its concept. */
  onTaskChange?: (task: Task) => void
}

type Confirm = { kind: 'refresh' } | { kind: 'remove' } | { kind: 'removeLine'; line: TaskConceptLine }

/** How the section draws the Task concept (contract §6.2). */
type Variant = 'linked' | 'lump' | 'unlinked'

/**
 * A task's Task concept (contract §6.2): live on the task page, read-only on the task detail page. Every write is sent
 * at once and its answer replaces the section.
 * - Linked: code and Unit, the whole description (page only; the detail page has it in its header), quantity, price
 *   and lines, with "Change concept", "Unlink", "Refresh" and "Remove".
 * - Lump (insumos without a Catalog concept): "Typed by hand" / "From insumos" and the lines; no quantity, Unit or
 *   description anywhere.
 * - Other unlinked: quantity with its Unit, price and lines, plus "Use a catalog concept" and "Remove".
 * The Task concept's description is never an input. Figures are drawn only when the server sent them.
 */
export function TaskConceptSection({ at, task, actions, editable: wantsEdit, reloadKey = 0, title, onTaskChange }: Props) {
  const { messages: m } = useLocale()
  const t = m.tasks.concept
  const { money } = useCurrency()
  const titleId = useId()
  const concept = useRemoteData(
    `${at.organizationId}:${at.siteId}:${at.goalId}:${task.id}:concept:${reloadKey}`,
    () => getTaskConcept(at, task.id),
    { gone: (error) => taskConceptErrorKind(error) === 'notFound' },
  )
  const [busy, setBusy] = useState(false)
  const running = useRef(false)
  const [notice, setNotice] = useState<{ text: string; offerRefresh?: boolean } | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [confirmError, setConfirmError] = useState<string | null>(null)
  const [changing, setChanging] = useState(false)
  const [details, setDetails] = useState(false)
  const view = concept.data
  const editable = wantsEdit && actions.edit
  const variant: Variant = !view ? 'unlinked' : view.linked ? 'linked' : actions.seePlanned && isLump(view) ? 'lump' : 'unlinked'
  const heading = title ?? (variant === 'lump' ? m.tasks.form.budgetSection : t.title)

  /** Run one write at a time; its answer replaces the section. Resolves with the failure message, or null. */
  async function write(action: () => Promise<TaskConceptView>, done?: string, offerRefresh = false): Promise<string | null> {
    if (running.current) return null
    running.current = true
    setBusy(true)
    setProblem(null)
    setNotice(null)
    try {
      const next = await action()
      concept.update(() => next)
      onTaskChange?.(taskWithConcept(task, next))
      const skipped = skippedText(next.skippedInsumoCodes, m)
      const text = [done ?? t.saved, skipped].filter(Boolean).join(' ')
      setNotice({ text, offerRefresh })
      return null
    } catch (failure) {
      if (taskConceptErrorKind(failure) === 'notFound') concept.reload()
      return taskConceptErrorText(failure, m, money)
    } finally {
      running.current = false
      setBusy(false)
    }
  }

  /** A write whose failure shows at the top of the section. */
  async function writeShown(action: () => Promise<TaskConceptView>, done?: string, offerRefresh = false) {
    const failure = await write(action, done, offerRefresh)
    if (failure) setProblem(failure)
    return failure
  }

  async function confirmed(): Promise<void> {
    if (!confirm || !view) return
    setConfirmError(null)
    if (confirm.kind === 'remove') {
      if (running.current) return
      running.current = true
      setBusy(true)
      try {
        await removeTaskConcept(at, task.id)
        setConfirm(null)
        onTaskChange?.(taskWithoutConcept(task))
      } catch (failure) {
        setConfirmError(taskConceptErrorText(failure, m, money))
      } finally {
        running.current = false
        setBusy(false)
      }
      return
    }
    const failure =
      confirm.kind === 'refresh'
        ? await write(() => refreshTaskConcept(at, task.id), t.refreshDone)
        : await write(() => removeTaskConceptLine(at, task.id, confirm.line.id))
    if (failure === null) setConfirm(null)
    else setConfirmError(failure)
  }

  function ask(next: Confirm) {
    setConfirmError(null)
    setNotice(null)
    setConfirm(next)
  }

  if (concept.status === 'error' && !view) {
    return (
      <section className="task-concept" aria-labelledby={titleId}>
        <h2 id={titleId} className="task-concept__title">
          {heading}
        </h2>
        <Notice tone="error" action={{ label: t.retry, onClick: concept.reload }}>
          {taskConceptErrorKind(concept.error) === 'notFound' ? t.errors.notFound : t.loadError}
        </Notice>
      </section>
    )
  }

  if (!view) {
    return (
      <section className="task-concept" aria-labelledby={titleId} aria-busy="true">
        <h2 id={titleId} className="task-concept__title">
          {heading}
        </h2>
        <SkeletonRows rows={4} />
      </section>
    )
  }

  const shown = conceptDisplay(view, { ...actions, edit: editable })
  const lump = variant === 'lump'
  const confirmBody =
    confirm?.kind === 'refresh'
      ? { title: t.refreshTitle, body: t.refreshConfirm, label: t.refresh, pending: t.refreshing }
      : confirm?.kind === 'remove'
        ? {
            title: lump ? t.removeLumpTitle : t.removeTitle,
            body: formatMessage(lump ? t.removeLumpConfirm : t.removeConfirm, {
              amount: money(view.plannedCost ?? task.allocatedBudget ?? 0),
            }),
            label: lump ? t.removeLump : t.remove,
            pending: t.removing,
          }
        : confirm?.kind === 'removeLine'
          ? {
              title: t.removeLineTitle,
              body:
                view.lines.length === 1 && view.priceMode === 'ANALYSIS'
                  ? t.removeLastConfirm
                  : formatMessage(t.removeLineBody, { name: confirm.line.insumoCodigo ?? confirm.line.description }),
              label: t.removeLine,
              pending: t.removing,
            }
          : null
  // A hand-made or former concept shows its Unit only when its quantity is known to be other than 1 (not a lump).
  const showIdentity = variant === 'linked' || (variant === 'unlinked' && shown.quantity)
  const linesHeading =
    view.priceMode === 'MANUAL' ? (lump ? t.linesTyped : t.linesManual) : t.lines

  return (
    <section className="task-concept" aria-labelledby={titleId} aria-busy={busy}>
      <header className="task-concept__header">
        <div className="task-concept__heading">
          <h2 id={titleId} className="task-concept__title">
            {heading}
          </h2>
          {showIdentity ? (
            <p className="task-concept__identity">
              {view.catalogConceptCode ? (
                <span className="task-concept__code data-mono">{view.catalogConceptCode}</span>
              ) : (
                <span className="badge">{t.handMade}</span>
              )}
              <span className="badge" data-tone="accent">
                {formatMessage(m.conceptos.analysis.unit, { unidad: view.unit })}
              </span>
              {view.awaitingPrice ? <AwaitingPriceBadge label={m.selection.awaitingPriceTag} /> : null}
            </p>
          ) : view.awaitingPrice ? (
            <p className="task-concept__identity">
              <AwaitingPriceBadge label={m.selection.awaitingPriceTag} />
            </p>
          ) : null}
          {variant === 'linked' && editable ? <p className="task-concept__text">{view.description}</p> : null}
        </div>
        {editable ? (
          <div className="task-concept__actions">
            <button type="button" className="task-link" disabled={busy} aria-expanded={changing} onClick={() => setChanging(!changing)}>
              {variant === 'linked' ? t.changeConcept : m.tasks.form.useCatalogConcept}
            </button>
            {variant === 'linked' ? (
              <>
                <button type="button" className="task-link" disabled={busy} onClick={() => void writeShown(() => unlinkTaskConcept(at, task.id), t.unlinkDone)}>
                  {t.unlink}
                </button>
                <button type="button" className="task-link" disabled={busy} onClick={() => ask({ kind: 'refresh' })}>
                  {t.refresh}
                </button>
              </>
            ) : null}
            <button type="button" className="task-link task-link--danger" disabled={busy} onClick={() => ask({ kind: 'remove' })}>
              {lump ? t.removeLump : t.remove}
            </button>
          </div>
        ) : null}
      </header>

      {editable && changing ? (
        <div className="task-concept__change">
          <ConceptPicker
            organizationId={at.organizationId}
            siteId={at.siteId}
            inputId={`${titleId}-change`}
            label={variant === 'linked' ? t.changeConceptTitle : t.searchLabel}
            disabled={busy}
            onPick={(concepto) =>
              void writeShown(() => linkTaskConcept(at, task.id, concepto.codigo), t.changeDone, true).then((failure) => {
                if (failure === null) setChanging(false)
              })
            }
          />
        </div>
      ) : null}

      {notice ? (
        <Notice
          tone="success"
          action={notice.offerRefresh && view.linked ? { label: t.refresh, onClick: () => ask({ kind: 'refresh' }) } : undefined}
        >
          {notice.text}
        </Notice>
      ) : null}
      {problem ? (
        <p className="form-error" role="alert">
          {problem}
        </p>
      ) : null}

      {confirm && confirmBody ? (
        <InlineConfirm
          title={confirmBody.title}
          body={confirmBody.body}
          confirmLabel={confirmBody.label}
          pendingLabel={confirmBody.pending}
          cancelLabel={t.cancel}
          busy={busy}
          error={confirmError}
          onConfirm={() => void confirmed()}
          onCancel={() => setConfirm(null)}
        />
      ) : null}

      {lump ? null : (
        <ConceptFigures view={view} shown={shown} />
      )}

      {!lump && shown.editQuantity && view.quantity !== null ? (
        <QuantityForm
          key={`${view.quantity}`}
          quantity={view.quantity}
          unit={view.unit}
          busy={busy}
          onSave={(quantity) => writeShown(() => updateTaskConcept(at, task.id, { quantity }))}
        />
      ) : null}

      {!lump && editable ? (
        <div className="task-concept__details">
          <button type="button" className="task-link" aria-expanded={details} onClick={() => setDetails(!details)}>
            {details ? t.hideDetails : t.editDetails}
          </button>
          {details ? (
            <UnitForm
              key={view.unit}
              unit={view.unit}
              busy={busy}
              onSave={async (unit) => {
                const failure = await writeShown(() => updateTaskConcept(at, task.id, { unit }))
                if (failure === null) setDetails(false)
              }}
            />
          ) : null}
        </div>
      ) : null}

      {lump || editable || shown.unitPrice ? (
        <TaskConceptPrice
          view={view}
          variant={lump ? 'lump' : 'concept'}
          editable={editable}
          busy={busy}
          onChange={(patch) => write(() => updateTaskConcept(at, task.id, patch))}
        />
      ) : null}

      <TaskConceptLines
        organizationId={at.organizationId}
        siteId={at.siteId}
        lines={view.lines}
        heading={linesHeading}
        note={variant === 'linked' ? formatMessage(t.linesPerUnit, { unit: view.unit }) : undefined}
        unused={view.priceMode === 'MANUAL'}
        linesCost={shown.linesCost ? view.linesCost : null}
        showQuantity={shown.lineQuantity}
        showAmount={shown.lineAmount}
        conceptUnit={lump ? undefined : view.unit}
        emptyText={lump ? null : t.noLines}
        editable={editable}
        busy={busy}
        onAdd={(line) => write(() => addTaskConceptLine(at, task.id, line))}
        onEdit={(line, patch) => write(() => updateTaskConceptLine(at, task.id, line.id, patch))}
        onRemove={(line) => ask({ kind: 'removeLine', line })}
      />

      {shown.execution && view.execution ? <PlannedVsSpent execution={view.execution} /> : null}
    </section>
  )
}

/** Quantity, unit price and Planned cost, each only when the caller may see it and the server sent it. */
function ConceptFigures({ view, shown }: { view: TaskConceptView; shown: ConceptDisplay }) {
  const { messages: m } = useLocale()
  const t = m.tasks.concept
  const { money } = useCurrency()
  const figures = [
    shown.quantity && view.quantity !== null ? { label: t.quantityField, value: `${String(view.quantity)} ${view.unit}` } : null,
    shown.unitPrice && view.unitPrice !== null ? { label: t.unitPrice, value: money(view.unitPrice) } : null,
    shown.plannedCost && view.plannedCost !== null ? { label: t.plannedCost, value: money(view.plannedCost) } : null,
  ].filter((figure) => figure !== null)
  if (figures.length === 0) return null
  return (
    <dl className="task-money task-concept__figures">
      {figures.map((figure) => (
        <div key={figure.label} className="task-money__figure">
          <dt>{figure.label}</dt>
          <dd className="data-mono">{figure.value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Planned, spent, remaining (or over by) and the Budget execution bar, with the tones of the task spending. */
function PlannedVsSpent({ execution }: { execution: Execution }) {
  const { messages: m } = useLocale()
  const t = m.tasks.concept
  const { money } = useCurrency()
  const over = execution.remaining < 0
  const titleId = useId()
  return (
    <section className="task-concept__execution" aria-labelledby={titleId}>
      <h4 id={titleId} className="concept-price__title">
        {t.plannedVsSpent}
      </h4>
      <dl className="task-money">
        <div className="task-money__figure">
          <dt>{t.plannedCost}</dt>
          <dd className="data-mono">{money(execution.planned)}</dd>
        </div>
        <div className="task-money__figure">
          <dt>{t.spent}</dt>
          <dd className="data-mono">{money(execution.spent)}</dd>
        </div>
        <div className="task-money__figure" data-tone={over ? 'danger' : undefined}>
          <dt>{over ? t.over : t.remaining}</dt>
          <dd className="data-mono">{money(Math.abs(execution.remaining))}</dd>
        </div>
      </dl>
      {execution.budgetExecution === null ? null : (
        <div className="task-money__meter" data-over={over || undefined}>
          <div className="task-money__track" aria-hidden="true">
            <span className="task-money__fill" style={{ width: `${Math.min(execution.budgetExecution, 100)}%` }} />
          </div>
          <p className="task-money__caption">{formatMessage(t.execution, { percent: execution.budgetExecution })}</p>
        </div>
      )}
    </section>
  )
}

type QuantityFormProps = {
  quantity: number
  unit: string
  busy: boolean
  onSave: (quantity: number) => Promise<string | null>
}

/** The Task concept's quantity, with its Unit as suffix; saving recomputes the Planned cost on the server. */
function QuantityForm({ quantity, unit, busy, onSave }: QuantityFormProps) {
  const { messages: m } = useLocale()
  const t = m.tasks.concept
  const id = useId()
  const errorId = useId()
  const [text, setText] = useState(String(quantity))
  const [invalid, setInvalid] = useState(false)
  const value = quantityValue(text)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (value === null) return setInvalid(true)
    if (value === quantity) return
    await onSave(value)
  }

  return (
    <form className="task-concept__quantity" onSubmit={(event) => void submit(event)} noValidate>
      <label htmlFor={id} className="concept-add__label">
        {t.quantityField}
      </label>
      <div className="concept-price__row">
        <span className="task-concept__suffixed">
          <NumberControl
            {...QUANTITY_RULES}
            id={id}
            className="form-field__control"
            aria-invalid={invalid}
            aria-describedby={invalid ? errorId : undefined}
            readOnly={busy}
            value={text}
            onChange={(next) => {
              setText(next)
              setInvalid(false)
            }}
          />
          <span className="data-mono cell-muted">{unit}</span>
        </span>
        <button type="submit" className="button button--small" disabled={busy || value === quantity} aria-busy={busy}>
          {busy ? t.saving : t.saveChange}
        </button>
      </div>
      {invalid ? (
        <p id={errorId} className="form-field__error" role="alert">
          {t.validation.quantity}
        </p>
      ) : null}
    </form>
  )
}

type UnitFormProps = {
  unit: string
  busy: boolean
  onSave: (unit: string) => Promise<void>
}

/** The concept's Unit, behind "Edit details"; sent only when it changed. The description is never edited here. */
function UnitForm({ unit: stored, busy, onSave }: UnitFormProps) {
  const { messages: m } = useLocale()
  const t = m.tasks.concept
  const v = t.validation
  const [unit, setUnit] = useState(stored)
  const [submitted, setSubmitted] = useState(false)
  const unitError = !unit.trim() ? v.unitRequired : unit.trim().length > CONCEPT_TEXT_LIMITS.unit ? v.unitMax : undefined

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setSubmitted(true)
    if (unitError) return
    if (unit.trim() !== stored) await onSave(unit.trim())
  }

  return (
    <form className="task-concept__details-form" onSubmit={(event) => void submit(event)} noValidate>
      <Field
        config={{ name: 'conceptEditUnit', label: t.unitField, maxLength: CONCEPT_TEXT_LIMITS.unit, autoComplete: 'off' }}
        value={unit}
        error={submitted ? unitError : undefined}
        disabled={busy}
        onChange={setUnit}
      />
      <div className="button-row button-row--end">
        <button type="submit" className="button button--small" disabled={busy} aria-busy={busy}>
          {busy ? t.saving : t.saveChange}
        </button>
      </div>
    </form>
  )
}

type InlineConfirmProps = {
  title: string
  body: string
  confirmLabel: string
  pendingLabel: string
  cancelLabel: string
  busy: boolean
  error: string | null
  onConfirm: () => void
  onCancel: () => void
}

/**
 * A confirmation inside the section, next to what it changes: it takes focus when it opens and keeps the error
 * inside it.
 */
function InlineConfirm({ title, body, confirmLabel, pendingLabel, cancelLabel, busy, error, onConfirm, onCancel }: InlineConfirmProps) {
  const ref = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const bodyId = useId()

  useEffect(() => {
    ref.current?.focus()
  }, [])

  return (
    <div
      ref={ref}
      className="task-concept__confirm"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      tabIndex={-1}
    >
      <p id={titleId} className="task-concept__confirm-title">
        {title}
      </p>
      <p id={bodyId}>{body}</p>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="button-row button-row--end">
        <button type="button" className="button button--small" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </button>
        <button type="button" className="button button--small button--danger" onClick={onConfirm} disabled={busy} aria-busy={busy}>
          {busy ? pendingLabel : confirmLabel}
        </button>
      </div>
    </div>
  )
}
