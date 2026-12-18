import { useEffect, useId, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router'
import { useRemoteData } from '../../components/data/useRemoteData'
import { FilterTabs } from '../../components/filter'
import { NumberControl } from '../../components/form'
import { BackLink, Notice, SkeletonForm, SkeletonRows } from '../../components/page'
import { useCurrency } from '../../currency'
import { formatMessage, useLocale } from '../../i18n'
import { listConceptoGrupos, searchConceptos, type ConceptSearchSource, type Concepto } from '../conceptos/conceptosApi'
import { QUANTITY_RULES, conceptoErrorKind, grupoLabel, priceLabel } from '../conceptos/conceptosRules'
import { MineTag } from '../conceptos/MineTag'
import { listGoals } from '../goals/goalsApi'
import { pageCount } from '../insumos/insumosApi'
import { useCurrentOrganization } from '../organizations/organizations-context'
import { usePermissions } from '../permissions'
import { listSiteAccess } from '../sites/sitesApi'
import { AwaitingPriceBadge } from '../tasks/TaskBits'
import { fallbackReturn, safeReturnTo } from '../tasks/taskFormRoute'
import type { PhaseRef } from '../tasks/tasksApi'
import {
  confirmSelection,
  previewSelection,
  type PreviewConcept,
  type SelectionPreview,
} from './conceptSelectionApi'
import {
  addConcept,
  budgetState,
  canBuildFromConcepts,
  changeQuantity,
  groupKey,
  groupSelection,
  isFull,
  removeConcept,
  selectionBody,
  selectionErrorText,
  selectionIssues,
  subpartidaName,
  type SelectedConcept,
  type SubpartidaNames,
} from './conceptSelectionRules'
import '../conceptos/conceptos.css'
import './conceptSelection.css'

/**
 * Build part of a Partida from concepts (company-concepts.md §5, §7.1): search both concept lists, choose up to 200
 * with a quantity each, name the Subpartidas the server will make per Group, review the totals against the Partida
 * budget, then create everything at once. BUILD_FROM_CONCEPTS on the Site.
 */
export function ConceptSelectionPage() {
  const { siteId, goalId } = useParams()
  const organization = useCurrentOrganization()
  if (!siteId || !goalId) return null
  return (
    <SelectionLoader
      key={`${organization.id}:${siteId}:${goalId}`}
      at={{ organizationId: organization.id, siteId, goalId }}
    />
  )
}

function SelectionLoader({ at }: { at: PhaseRef }) {
  const { messages: m } = useLocale()
  const t = m.selection
  const [searchParams] = useSearchParams()
  const { access } = usePermissions()
  const returnTo = safeReturnTo(searchParams.get('returnTo'), fallbackReturn(at.siteId, at.goalId))
  const goals = useRemoteData(`${at.organizationId}:${at.siteId}:goals`, () => listGoals(at.organizationId, at.siteId))
  const people = useRemoteData(`${at.organizationId}:${at.siteId}:access`, () =>
    listSiteAccess(at.organizationId, at.siteId),
  )

  useEffect(() => {
    document.title = `${t.title} | Construx`
  }, [t.title])

  const goal = goals.data?.find((item) => item.id === at.goalId)
  const onSite = people.data && access ? people.data.some((person) => person.membershipId === access.membershipId) : undefined

  let body
  if (goals.status === 'error') {
    body = (
      <Notice tone="error" action={{ label: t.retry, onClick: goals.reload }}>
        {t.loadError}
      </Notice>
    )
  } else if (!access || !goals.data || (people.status !== 'ready' && people.status !== 'error')) {
    body = <SkeletonForm fields={4} />
  } else if (!goal) {
    body = <Notice tone="error">{t.notFound}</Notice>
  } else if (!canBuildFromConcepts(access, at.siteId, onSite)) {
    body = <Notice tone="error">{t.forbidden}</Notice>
  } else {
    body = <SelectionBuilder at={at} returnTo={returnTo} />
  }

  return (
    <div className="page page--wide concept-selection">
      <BackLink to={returnTo}>{t.back}</BackLink>
      <header className="page-header">
        <div className="page-header__text">
          <h1>{t.title}</h1>
          <p>{goal ? formatMessage(t.partida, { name: goal.name }) : t.intro}</p>
        </div>
      </header>
      {goal ? <p className="cell-muted concept-selection__intro">{t.intro}</p> : null}
      {body}
    </div>
  )
}

type Busy = 'idle' | 'reviewing' | 'creating'

function SelectionBuilder({ at, returnTo }: { at: PhaseRef; returnTo: string }) {
  const { messages: m } = useLocale()
  const t = m.selection
  const { money } = useCurrency()
  const navigate = useNavigate()
  const [items, setItems] = useState<SelectedConcept[]>([])
  const [names, setNames] = useState<SubpartidaNames>({})
  const [preview, setPreview] = useState<SelectionPreview | null>(null)
  const [stale, setStale] = useState(false)
  const [busy, setBusy] = useState<Busy>('idle')
  const [error, setError] = useState<string | null>(null)
  const [showIssues, setShowIssues] = useState(false)

  const groups = groupSelection(items)
  const issues = selectionIssues(items, names, m)
  const chosen = new Set(items.map((item) => item.codigo))
  const full = isFull(items)
  const locked = busy !== 'idle'

  /** Any change to the selection makes the reviewed totals stale. */
  function change(next: SelectedConcept[]) {
    setItems(next)
    invalidate()
  }

  function invalidate() {
    if (preview) setStale(true)
    setPreview(null)
    setError(null)
  }

  function rename(grupo: string | null, name: string) {
    setNames((current) => ({ ...current, [groupKey(grupo)]: name }))
    invalidate()
  }

  async function review() {
    const body = selectionBody(items, names, m)
    setShowIssues(true)
    if (!body) return
    setBusy('reviewing')
    setError(null)
    try {
      setPreview(await previewSelection(at, body))
      setStale(false)
    } catch (caught) {
      setError(selectionErrorText(caught, m, money))
    } finally {
      setBusy('idle')
    }
  }

  async function create() {
    const body = selectionBody(items, names, m)
    if (!body || !preview?.fits) return
    setBusy('creating')
    setError(null)
    try {
      const result = await confirmSelection(at, body)
      navigate(returnTo, {
        replace: true,
        state: {
          savedTask: {
            name: '',
            created: true,
            selection: { taskCount: result.taskCount, subpartidaCount: result.subpartidas.length },
          },
        },
      })
    } catch (caught) {
      setError(selectionErrorText(caught, m, money))
      // The server's figures moved (another selection, a budget change): review again before retrying.
      setPreview(null)
      setBusy('idle')
    }
  }

  /** The reviewed figures of one concept, while the preview matches the selection. */
  const reviewed = new Map<string, PreviewConcept>(
    (preview?.subpartidas ?? []).flatMap((sub) => sub.concepts.map((concept) => [concept.codigo, concept] as const)),
  )
  const subtotal = new Map((preview?.subpartidas ?? []).map((sub) => [groupKey(sub.grupo), sub.total]))

  return (
    <div className="concept-selection__layout">
      <SelectionSearch
        organizationId={at.organizationId}
        chosen={chosen}
        full={full}
        disabled={locked}
        onAdd={(concepto) => change(addConcept(items, concepto))}
      />

      <section className="concept-selection__panel" aria-labelledby="concept-selection-chosen">
        <header className="concept-selection__panel-head">
          <h2 id="concept-selection-chosen">{t.selectionHeading}</h2>
          <span className="data-mono concept-selection__count" data-full={full || undefined}>
            {formatMessage(t.count, { count: items.length })}
          </span>
        </header>
        {full ? <p className="cell-muted">{t.limit}</p> : null}

        {items.length === 0 ? (
          <p className="concept-selection__empty">{t.empty}</p>
        ) : (
          <ol className="concept-selection__groups">
            {groups.map((group) => {
              const name = subpartidaName(group.grupo, names, m)
              const nameIssue = showIssues ? issues.names[group.key] : undefined
              const untouched = group.grupo !== null && names[group.key] === undefined
              const total = subtotal.get(group.key)
              return (
                <li key={group.key} className="selection-group">
                  <SubpartidaNameField
                    value={name}
                    error={nameIssue}
                    hint={untouched ? t.renameHint : undefined}
                    total={total === undefined ? undefined : money(total)}
                    disabled={locked}
                    onChange={(value) => rename(group.grupo, value)}
                  />
                  <ul className="selection-group__concepts">
                    {group.items.map((item) => (
                      <SelectedRow
                        key={item.codigo}
                        item={item}
                        reviewed={reviewed.get(item.codigo)}
                        error={showIssues ? issues.quantities[item.codigo] : undefined}
                        disabled={locked}
                        onQuantity={(quantity) => change(changeQuantity(items, item.codigo, quantity))}
                        onRemove={() => change(removeConcept(items, item.codigo))}
                      />
                    ))}
                  </ul>
                </li>
              )
            })}
          </ol>
        )}

        {items.length > 0 ? (
          <div className="concept-selection__footer">
            {preview ? <Totals preview={preview} /> : null}
            {stale && !preview ? <p className="cell-muted">{t.stale}</p> : null}
            {showIssues && selectionBody(items, names, m) === null ? (
              <p className="form-field__error" role="alert">
                {t.fixFirst}
              </p>
            ) : null}
            {error ? <Notice tone="error">{error}</Notice> : null}
            <div className="button-row">
              <button
                type="button"
                className={preview ? 'button' : 'button button--primary'}
                disabled={locked}
                aria-busy={busy === 'reviewing'}
                onClick={() => void review()}
              >
                {busy === 'reviewing' ? t.reviewing : t.review}
              </button>
              {preview?.fits ? (
                <button
                  type="button"
                  className="button button--primary"
                  disabled={locked}
                  aria-busy={busy === 'creating'}
                  onClick={() => void create()}
                >
                  {busy === 'creating' ? t.creating : formatMessage(t.confirm, { count: preview.conceptCount })}
                </button>
              ) : null}
            </div>
            {!preview ? <p className="cell-muted">{t.reviewFirst}</p> : null}
          </div>
        ) : null}
      </section>
    </div>
  )
}

type NameFieldProps = {
  value: string
  error?: string
  hint?: string
  /** The reviewed subtotal, already formatted. */
  total?: string
  disabled: boolean
  onChange: (value: string) => void
}

function SubpartidaNameField({ value, error, hint, total, disabled, onChange }: NameFieldProps) {
  const { messages: m } = useLocale()
  const t = m.selection
  const id = useId()
  const hintId = useId()
  const errorId = useId()
  const described = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined
  return (
    <div className="form-field selection-group__name" data-state={error ? 'invalid' : 'idle'}>
      <div className="selection-group__name-head">
        <label className="form-field__label" htmlFor={id}>
          {t.subpartidaName}
        </label>
        {total ? <span className="data-mono selection-group__total">{total}</span> : null}
      </div>
      <div className="form-field__box">
        <input
          id={id}
          type="text"
          className="form-field__control"
          value={value}
          maxLength={200}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          aria-describedby={described}
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      {hint ? (
        <p id={hintId} className="form-field__hint">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="form-field__error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

type SelectedRowProps = {
  item: SelectedConcept
  reviewed: PreviewConcept | undefined
  error?: string
  disabled: boolean
  onQuantity: (quantity: string) => void
  onRemove: () => void
}

function SelectedRow({ item, reviewed, error, disabled, onQuantity, onRemove }: SelectedRowProps) {
  const { messages: m } = useLocale()
  const t = m.selection
  const { money } = useCurrency()
  const quantityId = useId()
  const errorId = useId()
  const price = priceLabel(item, m, money)
  return (
    <li className="selection-row" data-state={error ? 'invalid' : 'idle'}>
      <div className="selection-row__text">
        <p className="selection-row__code data-mono">
          {item.codigo}
          <MineTag source={item.source} />
        </p>
        <p className="selection-row__description">{item.descripcion}</p>
        <p className="selection-row__meta">
          {reviewed ? (
            <>
              <span className="data-mono">{formatMessage(t.plannedCost, { amount: money(reviewed.plannedCost) })}</span>
              {reviewed.awaitingPrice ? <AwaitingPriceBadge label={t.awaitingPriceTag} /> : null}
            </>
          ) : (
            <span className="data-mono cell-muted">
              {formatMessage(m.conceptos.price.perUnit, { unidad: item.unidad })}: {price.amount}
            </span>
          )}
        </p>
        {reviewed && reviewed.skippedInsumoCodes.length > 0 ? (
          <p className="cell-muted selection-row__note">
            {formatMessage(t.skipped, { codes: reviewed.skippedInsumoCodes.join(', ') })}
          </p>
        ) : null}
      </div>
      <div className="selection-row__controls">
        <label className="visually-hidden" htmlFor={quantityId}>
          {formatMessage(t.quantityLabel, { code: item.codigo })}
        </label>
        <div className="selection-row__quantity">
          <NumberControl
            id={quantityId}
            className="form-field__control"
            value={item.quantity}
            decimals={QUANTITY_RULES.decimals}
            maxDigits={QUANTITY_RULES.maxDigits}
            disabled={disabled}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            onChange={onQuantity}
          />
          <span className="selection-row__unit data-mono" aria-hidden="true">
            {item.unidad}
          </span>
        </div>
        <button
          type="button"
          className="selection-row__remove"
          disabled={disabled}
          aria-label={formatMessage(t.removeLabel, { code: item.codigo })}
          onClick={onRemove}
        >
          {t.remove}
        </button>
      </div>
      {error ? (
        <p id={errorId} className="form-field__error selection-row__error" role="alert">
          {error}
        </p>
      ) : null}
    </li>
  )
}

/** Total, what the Partida has left, and whether it fits; the awaiting-price note when some concepts have no price. */
function Totals({ preview }: { preview: SelectionPreview }) {
  const { messages: m } = useLocale()
  const t = m.selection
  const { money } = useCurrency()
  const state = budgetState(preview)
  return (
    <section className="selection-totals" data-state={state} aria-labelledby="concept-selection-totals" role="status">
      <h3 id="concept-selection-totals" className="visually-hidden">
        {t.totalsHeading}
      </h3>
      <p className="selection-totals__total data-mono">{formatMessage(t.total, { amount: money(preview.total) })}</p>
      {preview.available !== null ? (
        <p className="data-mono">{formatMessage(t.available, { amount: money(preview.available) })}</p>
      ) : null}
      {state === 'fits' ? <p className="selection-totals__verdict">{t.fits}</p> : null}
      {state === 'over' ? (
        <p className="selection-totals__verdict">
          {formatMessage(t.over, { amount: money(preview.shortfall ?? 0) })}
        </p>
      ) : null}
      {state === 'noBudget' ? <p className="selection-totals__verdict">{t.noBudget}</p> : null}
      {preview.awaitingPriceCount > 0 ? (
        <p className="selection-totals__note">
          <AwaitingPriceBadge label={t.awaitingPriceTag} />{' '}
          {formatMessage(t.awaitingPriceNote, { count: preview.awaitingPriceCount })}
        </p>
      ) : null}
    </section>
  )
}

const PAGE_SIZE = 20
const TYPING_DELAY_MS = 300

type SearchProps = {
  organizationId: string
  chosen: ReadonlySet<string>
  full: boolean
  disabled: boolean
  onAdd: (concepto: Concepto) => void
}

/** Both concept lists, the company's first and marked, with the search, Group and list filters. */
function SelectionSearch({ organizationId, chosen, full, disabled, onAdd }: SearchProps) {
  const { messages: m } = useLocale()
  const t = m.selection
  const c = m.conceptos
  const { money } = useCurrency()
  const searchId = useId()
  const grupoId = useId()
  const [typed, setTyped] = useState('')
  const [filter, setFilter] = useState<{ q: string; grupo: string; page: number; source: ConceptSearchSource }>({
    q: '',
    grupo: '',
    page: 0,
    source: 'ALL',
  })

  useEffect(() => {
    const timer = setTimeout(() => setFilter((f) => (f.q === typed ? f : { ...f, q: typed, page: 0 })), TYPING_DELAY_MS)
    return () => clearTimeout(timer)
  }, [typed])

  const grupos = useRemoteData(`${organizationId}:concepto-grupos`, () => listConceptoGrupos(organizationId))
  const found = useRemoteData(
    `${organizationId}:selection-search:${filter.q}:${filter.grupo}:${filter.source}:${filter.page}`,
    () => searchConceptos(organizationId, { ...filter, size: PAGE_SIZE }),
    { remember: false },
  )
  const data = found.data
  const pages = data ? pageCount(data.total, PAGE_SIZE) : 1
  const sources: { value: ConceptSearchSource; label: string }[] = [
    { value: 'ALL', label: c.import.sourceAll },
    { value: 'CATALOG', label: c.import.sourceCatalog },
    { value: 'COMPANY', label: c.import.sourceCompany },
  ]

  return (
    <section className="concept-selection__search" aria-labelledby="concept-selection-search">
      <h2 id="concept-selection-search">{t.searchHeading}</h2>
      <FilterTabs
        label={c.import.sourceFilter}
        options={sources}
        value={filter.source}
        onChange={(source) => setFilter({ ...filter, source, page: 0 })}
      />
      <div className="conceptos-filters">
        <label htmlFor={searchId}>
          <span>{c.search}</span>
          <input
            id={searchId}
            type="search"
            className="form-field__control"
            value={typed}
            placeholder={c.searchPlaceholder}
            autoComplete="off"
            onChange={(event) => setTyped(event.target.value)}
          />
        </label>
        <label htmlFor={grupoId}>
          <span>{c.group}</span>
          <select
            id={grupoId}
            className="form-field__control"
            value={filter.grupo}
            onChange={(event) => setFilter({ ...filter, grupo: event.target.value, page: 0 })}
          >
            <option value="">{c.allGroups}</option>
            {(grupos.data ?? []).map((grupo) => (
              <option key={grupo.grupo} value={grupo.grupo}>
                {grupoLabel(grupo.grupo, m)} ({grupo.count.toLocaleString()})
              </option>
            ))}
          </select>
        </label>
      </div>

      {found.status === 'error' && !data ? (
        <Notice tone="error" action={{ label: c.retry, onClick: found.reload }}>
          {conceptoErrorKind(found.error) === 'unavailable' ? m.insumos.unavailable : c.loadError}
        </Notice>
      ) : !data ? (
        <SkeletonRows rows={6} />
      ) : data.items.length === 0 ? (
        <p className="cell-muted">{c.empty}</p>
      ) : (
        <>
          <p className="cell-muted" role="status">
            {formatMessage(c.results, { total: data.total.toLocaleString() })}
          </p>
          <ul className="selection-results">
            {data.items.map((concepto) => {
              const added = chosen.has(concepto.codigo)
              const price = priceLabel(concepto, m, money)
              return (
                <li key={concepto.codigo} className="selection-result" data-added={added || undefined}>
                  <div className="selection-result__text">
                    <p className="selection-row__code data-mono">
                      {concepto.codigo}
                      <MineTag source={concepto.source} />
                    </p>
                    <p className="selection-row__description">{concepto.descripcion}</p>
                    <p className="data-mono cell-muted selection-result__meta">
                      {concepto.unidad} · {price.amount}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="button button--small"
                    disabled={added || full || disabled}
                    aria-label={added ? undefined : formatMessage(t.addLabel, { code: concepto.codigo })}
                    onClick={() => onAdd(concepto)}
                  >
                    {added ? t.added : t.add}
                  </button>
                </li>
              )
            })}
          </ul>
          {pages > 1 ? (
            <div className="button-row conceptos-pager">
              <button
                type="button"
                className="button button--small"
                disabled={filter.page === 0}
                onClick={() => setFilter({ ...filter, page: filter.page - 1 })}
              >
                {c.previous}
              </button>
              <span className="cell-muted">{formatMessage(c.page, { page: filter.page + 1, pages })}</span>
              <button
                type="button"
                className="button button--small"
                disabled={filter.page + 1 >= pages}
                onClick={() => setFilter({ ...filter, page: filter.page + 1 })}
              >
                {c.next}
              </button>
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}
