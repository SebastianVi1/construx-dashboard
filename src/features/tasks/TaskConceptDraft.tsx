import { useId, useRef, useState, type ReactNode } from 'react'
import { Field, MONEY_DIGITS } from '../../components/form'
import { useCurrency } from '../../currency'
import { formatMessage, useLocale } from '../../i18n'
import { QUANTITY_RULES } from '../conceptos/conceptosRules'
import type { Insumo } from '../insumos/insumosApi'
import type { NewTaskConceptLine } from './taskConceptApi'
import { ConceptPicker } from './ConceptPicker'
import { TaskConceptLines } from './TaskConceptLines'
import {
  TASK_CONCEPT_LINE_LIMIT,
  conceptDraftErrors,
  conceptFieldIds,
  draftLineOf,
  draftLineRow,
  handDraftLine,
  overrun,
  type BudgetSource,
  type ConceptDraft,
  type ConceptDraftField,
  type DescriptionSource,
} from './taskConceptRules'

/** Which draft inputs show their message: all after a failed save, otherwise the visited ones. */
function useShownErrors(draft: ConceptDraft, showAll: boolean) {
  const { messages: m } = useLocale()
  const currency = useCurrency()
  const [visited, setVisited] = useState<ReadonlySet<ConceptDraftField>>(() => new Set())
  const all = conceptDraftErrors(draft, m, currency)
  return {
    shown: (field: ConceptDraftField) => (showAll || visited.has(field) ? all[field] : undefined),
    visit: (field: ConceptDraftField) => setVisited((current) => new Set(current).add(field)),
  }
}

/** Whether the picked concept has no company price, so a unit price must be typed. */
function unpriced(draft: ConceptDraft): boolean {
  return draft.picked !== null && (draft.picked.priceSource === 'NONE' || draft.picked.price === null)
}

type ChoiceOption<T extends string> = { value: T; label: string; disabled?: boolean }

type ChoiceProps<T extends string> = {
  legend: string
  /** Show the legend as a label above the options, or keep it for assistive technology only. */
  legendVisible?: boolean
  value: T
  options: ChoiceOption<T>[]
  disabled: boolean
  onChange: (value: T) => void
}

/** A segmented choice, the same control as the conceptos Price mode switch. */
function Choice<T extends string>({ legend, legendVisible = true, value, options, disabled, onChange }: ChoiceProps<T>) {
  const name = useId()
  return (
    <fieldset className="task-form__choice" disabled={disabled}>
      <legend className={legendVisible ? 'form-field__label' : 'visually-hidden'}>{legend}</legend>
      <span className="concept-price__switch">
        {options.map((option) => (
          <label key={option.value} data-checked={value === option.value} data-disabled={option.disabled || undefined}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
            />
            <span>{option.label}</span>
          </label>
        ))}
      </span>
    </fieldset>
  )
}

type DescriptionSourceProps = {
  organizationId: string
  siteId: string
  draft: ConceptDraft
  onChange: (draft: ConceptDraft) => void
  /** A save was attempted: every invalid input shows its message, not only the visited ones. */
  showAll: boolean
  disabled: boolean
  /** Edit mode on a task that already has a typed description: picking a concept replaces it. */
  replacesDescription: boolean
  /** The description textarea (or its read-only text), shown for "Write it". */
  writeSlot: ReactNode
}

/**
 * "Description" in the Task section (contract §6.2): written, or a Catalog concept's whole description, never both.
 * With the catalog source there is no description input: the concept's text becomes the task's, copied by the server.
 */
export function DescriptionSourceField({
  organizationId,
  siteId,
  draft,
  onChange,
  showAll,
  disabled,
  replacesDescription,
  writeSlot,
}: DescriptionSourceProps) {
  const { messages: m } = useLocale()
  const t = m.tasks.concept
  const f = m.tasks.form
  const { money } = useCurrency()
  const { shown } = useShownErrors(draft, showAll)
  const set = (patch: Partial<ConceptDraft>) => onChange({ ...draft, ...patch })
  const noPrice = unpriced(draft)

  return (
    <div className="task-form__description">
      <Choice<DescriptionSource>
        legend={f.descriptionSource}
        value={draft.descriptionSource}
        disabled={disabled}
        options={[
          { value: 'write', label: f.descriptionWrite },
          { value: 'catalog', label: f.descriptionCatalog },
        ]}
        onChange={(descriptionSource) => set({ descriptionSource })}
      />
      {draft.descriptionSource === 'write' ? (
        writeSlot
      ) : draft.picked === null ? (
        <ConceptPicker
          organizationId={organizationId}
          siteId={siteId}
          inputId={conceptFieldIds.picked}
          label={t.searchLabel}
          error={shown('picked')}
          disabled={disabled}
          onPick={(concepto) => set({ picked: concepto })}
        />
      ) : (
        <div className="task-concept__picked">
          <p className="task-concept__code data-mono">{draft.picked.codigo}</p>
          <p className="task-concept__text task-form__concept-text">{draft.picked.descripcion}</p>
          <p className="task-concept__meta">
            <span className="badge" data-tone="accent">
              {formatMessage(m.conceptos.analysis.unit, { unidad: draft.picked.unidad })}
            </span>
            {noPrice ? (
              <span className="badge" data-tone="warning">
                {m.conceptos.price.none}
              </span>
            ) : (
              <span className="data-mono">
                {formatMessage(t.companyPrice, { price: money(draft.picked.price ?? 0) })}{' '}
                <span className="badge" data-tone={draft.picked.priceSource === 'ANALYSIS' ? 'accent' : undefined}>
                  {m.conceptos.price.source[draft.picked.priceSource === 'MANUAL' ? 'MANUAL' : 'ANALYSIS']}
                </span>
              </span>
            )}
          </p>
          <button type="button" className="button button--small" disabled={disabled} onClick={() => set({ picked: null })}>
            {t.pickAnother}
          </button>
        </div>
      )}
      {draft.descriptionSource === 'catalog' ? (
        <p className="task-concept__note">
          {f.conceptDescriptionHint}
          {replacesDescription ? ` ${f.replacesDescription}` : null}
        </p>
      ) : null}
    </div>
  )
}

type BudgetDraftProps = {
  organizationId: string
  siteId: string
  draft: ConceptDraft
  onChange: (draft: ConceptDraft) => void
  /** The budget choices the caller may use; "No budget" is always one. */
  sources: BudgetSource[]
  showAll: boolean
  disabled: boolean
  /** The preview of `draftPlannedCost`, or null while it cannot be computed. */
  plannedCost: number | null
  /** What the Partida has left for this task, or null when unknown. */
  available: number | null
  /** False when the Partida has no budget: every option but "No budget" is refused there (BUDGET_PARENT_MISSING). */
  partidaHasBudget: boolean
}

/**
 * The Budget section of a task without a Task concept (contract §6.2). With the catalog source: the quantity and an
 * optional unit price. Otherwise "No budget", "Typed by hand" or "From insumos", whose lines stay on the page until
 * Save. A live preview compares the result with what the Partida has left. Nothing is sent from here.
 */
export function BudgetDraft({
  organizationId,
  siteId,
  draft,
  onChange,
  sources,
  showAll,
  disabled,
  plannedCost,
  available,
  partidaHasBudget,
}: BudgetDraftProps) {
  const { messages: m } = useLocale()
  const t = m.tasks.concept
  const f = m.tasks.form
  const { money } = useCurrency()
  const { shown, visit } = useShownErrors(draft, showAll)
  const nextLineId = useRef(0)
  const set = (patch: Partial<ConceptDraft>) => onChange({ ...draft, ...patch })
  const catalog = draft.descriptionSource === 'catalog'
  const noPrice = unpriced(draft)
  const over = overrun(plannedCost, available)
  const linesError = shown('lines')
  const sourceLabels: Record<BudgetSource, string> = { none: f.budgetNone, typed: f.budgetTyped, insumos: f.budgetInsumos }
  const showPreview = catalog || draft.budgetSource !== 'none'

  function lineId(): string {
    nextLineId.current += 1
    return `draft-${nextLineId.current}`
  }

  /** A line is checked here as the server would check it (limit, duplicate code), so Save does not fail on it. */
  async function addLine(line: NewTaskConceptLine, insumo: Insumo | null): Promise<string | null> {
    if (draft.lines.length >= TASK_CONCEPT_LINE_LIMIT) {
      return formatMessage(t.errors.lineLimit, { limit: TASK_CONCEPT_LINE_LIMIT })
    }
    if (line.insumoCodigo === null) {
      set({ lines: [...draft.lines, handDraftLine(line, lineId())] })
      return null
    }
    if (insumo === null) return t.errors.failed
    if (draft.lines.some((existing) => existing.insumoCodigo === line.insumoCodigo)) return t.errors.duplicateLine
    set({ lines: [...draft.lines, draftLineOf(insumo, line.quantity, lineId())] })
    return null
  }

  return (
    <div className="task-form__budget">
      {catalog ? (
        <div className="task-concept__pair">
          <Field
            config={{ name: 'conceptQuantity', label: t.quantityField, type: 'number', ...QUANTITY_RULES, suffix: draft.picked?.unidad }}
            value={draft.quantity}
            error={shown('quantity')}
            disabled={disabled}
            onChange={(quantity) => set({ quantity })}
            onBlur={() => visit('quantity')}
          />
          <Field
            config={{
              name: 'conceptPrice',
              label: t.override,
              type: 'money',
              maxDigits: MONEY_DIGITS.amount,
              hint: noPrice ? t.noCompanyPrice : t.overrideHint,
            }}
            value={draft.price}
            error={shown('price')}
            disabled={disabled}
            onChange={(price) => set({ price })}
            onBlur={() => visit('price')}
          />
        </div>
      ) : (
        <>
          <Choice<BudgetSource>
            legend={f.budgetSource}
            value={draft.budgetSource}
            disabled={disabled}
            options={sources.map((value) => ({
              value,
              label: sourceLabels[value],
              disabled: value !== 'none' && !partidaHasBudget,
            }))}
            onChange={(budgetSource) => set({ budgetSource })}
          />
          {draft.budgetSource === 'typed' ? (
            <Field
              config={{ name: 'taskBudget', label: m.tasks.money.allocated, type: 'money', maxDigits: MONEY_DIGITS.amount, hint: m.tasks.budget.dialogBody }}
              value={draft.typedBudget}
              error={shown('typedBudget')}
              disabled={disabled}
              onChange={(typedBudget) => set({ typedBudget })}
              onBlur={() => visit('typedBudget')}
            />
          ) : null}
          {draft.budgetSource === 'insumos' ? (
            <div id={conceptFieldIds.lines} tabIndex={-1} className="task-form__lines" data-invalid={linesError ? true : undefined}>
              <TaskConceptLines
                organizationId={organizationId}
                siteId={siteId}
                lines={draft.lines.map(draftLineRow)}
                heading={t.lines}
                linesCost={draft.lines.length === 0 ? null : plannedCost}
                showQuantity
                showAmount
                emptyText={null}
                editable={!disabled}
                copiedQuantityOnly
                busy={disabled}
                onAdd={addLine}
                onEdit={async (line, patch) => {
                  // The patch holds only the changed values, already validated, with the cost in pesos.
                  set({ lines: draft.lines.map((existing) => (existing.id === line.id ? { ...existing, ...patch } : existing)) })
                  return null
                }}
                onRemove={(line) => set({ lines: draft.lines.filter((existing) => existing.id !== line.id) })}
              />
              {linesError ? (
                <p className="form-field__error" role="alert">
                  {linesError}
                </p>
              ) : null}
            </div>
          ) : null}
        </>
      )}

      {showPreview ? (
        <div className="task-concept__preview" role="status" aria-live="polite">
          <p className="data-mono">
            {plannedCost === null ? t.plannedCost : formatMessage(t.preview, { amount: money(plannedCost) })}
          </p>
          {available === null ? null : (
            <p className="data-mono cell-muted">{formatMessage(t.available, { amount: money(available) })}</p>
          )}
          {over === null ? null : <p className="task-concept__warning">{formatMessage(t.previewOver, { amount: money(over) })}</p>}
        </div>
      ) : null}
      {partidaHasBudget ? null : <p className="task-concept__warning">{t.errors.budgetParentMissing}</p>}
    </div>
  )
}
