import { useEffect, useId, useState } from 'react'
import { useRemoteData } from '../../components/data/useRemoteData'
import { useCurrency } from '../../currency'
import { useLocale } from '../../i18n'
import { searchConceptos, type Concepto } from '../conceptos/conceptosApi'
import { priceLabel } from '../conceptos/conceptosRules'
import { siteSectionUrl } from '../sites/siteNavigation'
import '../conceptos/conceptos.css'

const PICKER_SIZE = 8
const TYPING_DELAY_MS = 300

type Props = {
  organizationId: string
  /** The Site whose Concepts tab the "browse the catalog" link opens. */
  siteId: string
  /** Id of the search input, so a field error can point at it and a failed submit can focus it. */
  inputId: string
  label: string
  error?: string
  disabled?: boolean
  onPick: (concepto: Concepto) => void
}

/** Search the Catalog concepts by code or words and pick one; each result shows the company price. */
export function ConceptPicker({ organizationId, siteId, inputId, label, error, disabled, onPick }: Props) {
  const { messages: m } = useLocale()
  const t = m.tasks.concept
  const { money } = useCurrency()
  const resultsId = useId()
  const errorId = useId()
  const [typed, setTyped] = useState('')
  const [q, setQ] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), TYPING_DELAY_MS)
    return () => clearTimeout(timer)
  }, [typed])

  const results = useRemoteData(
    q ? `${organizationId}:task-concept-picker:${q}` : null,
    () => searchConceptos(organizationId, { q, grupo: '', page: 0, size: PICKER_SIZE }),
    { remember: false },
  )

  return (
    <div className="form-field task-concept__picker" data-state={error ? 'invalid' : 'idle'}>
      <label className="form-field__label" htmlFor={inputId}>
        {label}
      </label>
      <div className="form-field__box">
        <input
          id={inputId}
          type="search"
          className="form-field__control"
          value={typed}
          placeholder={t.searchPlaceholder}
          autoComplete="off"
          disabled={disabled}
          aria-controls={resultsId}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => setTyped(event.target.value)}
        />
      </div>
      {error ? (
        <p id={errorId} className="form-field__error" role="alert">
          {error}
        </p>
      ) : null}
      <a
        className="task-link task-concept__browse"
        href={siteSectionUrl(siteId, 'conceptos')}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t.browseCatalog}
      </a>
      <div id={resultsId} className="concept-picker" aria-live="polite">
        {!q ? null : results.status === 'error' ? (
          <p className="cell-muted">{t.searchError}</p>
        ) : !results.data ? null : results.data.items.length === 0 ? (
          <p className="cell-muted">{t.searchEmpty}</p>
        ) : (
          <ul>
            {results.data.items.map((option) => {
              const price = priceLabel(option, m, money)
              return (
                <li key={option.codigo}>
                  <button
                    type="button"
                    className="concept-picker__option"
                    disabled={disabled}
                    onClick={() => onPick(option)}
                  >
                    <span className="data-mono">{option.codigo}</span>
                    <span className="concept-picker__text">{option.descripcion}</span>
                    <span className="data-mono cell-muted">
                      {option.unidad} · {price.amount}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
